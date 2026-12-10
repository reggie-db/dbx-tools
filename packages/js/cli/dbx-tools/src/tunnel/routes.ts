/** Keep saved Portr routes registered independently of their upstream applications. */
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { acquireFileLock, onParentTerminationSignal, withProcessLock } from "@dbx-tools/core";
import { log, sleep, toError } from "@dbx-tools/shared-core";
import {
  installPortr,
  resolveTunnelTransport,
  resolveAuthGateConfig,
  resolveJwtVerifier,
  supervisePortr,
  writePortrConfig,
  type PortrConfig,
  type PortrInstallOptions,
  type ProcessSupervisor,
  type AuthGateApi,
} from "@dbx-tools/tunnel";
import getPort from "get-port";

import { startGateApp } from "./app.ts";
import { resolveTunnelOptions, type TunnelOptions, type ResolvedTunnelOptions } from "./options.ts";
import { startProxy } from "./proxy.ts";
import {
  openTunnelStore,
  tunnelStoreConfig,
  type TunnelRoute,
  type TunnelSettings,
  type TunnelStore,
} from "./store.ts";

const logger = log.logger("tunnel:routes");

type StartRoutes = typeof startManagedRoutes;

/** Reconcile all routes into one Portr client; backing ports need not be listening. */
export class RouteCoordinator {
  private active?: { revision: string; supervisor: ProcessSupervisor };
  private readonly lockKey = ["tunnel", "coordinator", randomUUID()];

  constructor(
    private readonly store: TunnelStore,
    private readonly startRoutes: StartRoutes,
  ) {}

  refresh(): Promise<void> {
    return withProcessLock(this.lockKey, async () => {
      const [routes, settings] = await Promise.all([this.store.routes(), this.store.settings()]);
      const revision = JSON.stringify([routes, settings]);
      if (this.active?.revision === revision) return;
      await this.stopActive();
      if (!routes.length) return;
      try {
        this.active = { revision, supervisor: await this.startRoutes(routes, settings) };
      } catch (error) {
        logger.warn("routes could not start; retrying on next reconciliation", {
          error: toError(error),
        });
      }
    });
  }

  stop(): Promise<void> {
    return withProcessLock(this.lockKey, () => this.stopActive());
  }

  private async stopActive(): Promise<void> {
    const active = this.active;
    await active?.supervisor.stop();
    this.active = undefined;
  }
}

/** Bind route-scoped JWT verifiers to a shared session gate and independent Portr clients. */
export async function startManagedRoutes(
  routes: readonly TunnelRoute[],
  settings: TunnelSettings,
  sqlitePath?: string,
  options: TunnelOptions = {},
  installOptions: PortrInstallOptions = {},
): Promise<ProcessSupervisor> {
  const proxyStops: Array<() => Promise<void>> = [];
  const configurations: PortrConfig[] = [];
  const portrClients: ProcessSupervisor[] = [];
  const configPaths: string[] = [];
  let gate: AuthGateApi | undefined;
  const routeOptions: ResolvedTunnelOptions[] = [];
  let stopping: Promise<void> | undefined;
  const stop = (): Promise<void> => {
    stopping ??= (async () => {
      try {
        await Promise.allSettled(portrClients.map((client) => client.stop()));
      } finally {
        try {
          await Promise.all(proxyStops.map((close) => close()));
        } finally {
          try {
            await gate?.close();
          } finally {
            await Promise.all(configPaths.map((path) => rm(path, { force: true })));
          }
        }
      }
    })();
    return stopping;
  };
  try {
    for (const route of routes) {
      const port = await getPort({
        host: "127.0.0.1",
        exclude: routes.map(({ appPort }) => appPort),
      });
      const resolved = resolveTunnelOptions({
        ...options,
        subdomain: route.subdomain,
        publicDomain:
          route.publicDomain ??
          options.publicDomain ??
          (options.portrServer || settings.portrServer
            ? `${route.subdomain}.${options.portrServer ?? settings.portrServer}`
            : undefined),
        portrServer: options.portrServer ?? settings.portrServer,
        appPort: route.appPort,
        port,
        allow: options.allow ?? (settings.authAllow ? [settings.authAllow] : undefined),
      });
      if (resolved.transport !== "portr") {
        throw new Error(
          "Saved routes support Portr only; use dbx tunnel http for FRP or both transports",
        );
      }
      if (!resolved.portr) throw new Error("Portr token and server are required");
      configurations.push(resolved.portr);
      routeOptions.push(resolved);
    }
    const [first] = configurations;
    if (!first) throw new Error("At least one route is required");
    // Resolve every key before opening any listener or publishing a route.
    const verifiers = await Promise.all(
      routeOptions.map((resolved) => resolveJwtVerifier(resolved.gate)),
    );
    const firstOptions = routeOptions[0];
    if (!firstOptions) throw new Error("At least one route is required");
    if (!firstOptions.gate.insecure) {
      gate = await startGateApp(
        {
          ...firstOptions.gateConfig,
          publicDomain: `${first.subdomain}.${first.server}`,
          publicDomains: configurations.map(({ subdomain, server }) => `${subdomain}.${server}`),
          sqlitePath: options.sqlitePath ?? sqlitePath,
        },
        { verifyJwt: verifiers[0] },
      );
    }
    for (const [index, route] of routes.entries()) {
      const configuration = configurations[index];
      if (!configuration) throw new Error("Missing Portr route configuration");
      const resolved = routeOptions[index];
      if (!resolved) throw new Error("Missing route options");
      proxyStops.push(
        await startProxy({
          publicPort: configuration.port,
          publicDomain: `${configuration.subdomain}.${configuration.server}`,
          appPort: route.appPort,
          gate: gate ? { ...gate, verifyJwt: verifiers[index] } : undefined,
          gatePaths: ["/"],
          forwardHeaders: resolved.gate.forwardHeaders,
          brandName: resolved.gate.brandName,
          passkeyNamePrefix: resolved.gate.passkeyNamePrefix,
          bindHosts: ["127.0.0.1"],
          rewriteUpstreamHost: route.rewriteUpstreamHost,
        }),
      );
    }
    const env = await installPortr(installOptions);
    for (const configuration of configurations) {
      configPaths.push(await writePortrConfig(configuration, env));
      portrClients.push(supervisePortr(configuration, env));
    }
    return { stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

/** Follow changes to the route store until the CLI is stopped. */
export async function serveRoutes(
  location: string,
  intervalMs = 3_000,
  options: TunnelOptions = {},
): Promise<void> {
  // Validate options now; resolve optional JWT verifiers after route discovery.
  resolveAuthGateConfig(options);
  if (resolveTunnelTransport(options.transport) !== "portr") {
    throw new Error("Saved routes require Portr; use dbx tunnel http for FRP or both transports");
  }
  const storeConfig = tunnelStoreConfig(location);
  const lease = await acquireFileLock(["tunnel", "routes", storeConfig], { timeoutMs: 0 });
  let store: TunnelStore;
  try {
    store = await openTunnelStore(storeConfig);
  } catch (error) {
    await lease.release();
    throw error;
  }
  const sqlitePath =
    storeConfig.kind === "sqlite" ? join(dirname(storeConfig.path), "auth.sqlite") : undefined;
  const coordinator = new RouteCoordinator(store, (routes, settings) =>
    startManagedRoutes(routes, settings, sqlitePath, options),
  );
  const controller = new AbortController();
  const stopSignals = onParentTerminationSignal(() => controller.abort());
  try {
    while (!controller.signal.aborted) {
      try {
        await coordinator.refresh();
      } catch (error) {
        logger.warn("route reconciliation failed; retrying", { error: toError(error) });
      }
      try {
        await sleep(intervalMs, controller.signal);
      } catch {
        break;
      }
    }
  } finally {
    stopSignals();
    try {
      await coordinator.stop();
    } finally {
      try {
        await store.close();
      } finally {
        await lease.release();
      }
    }
  }
}
