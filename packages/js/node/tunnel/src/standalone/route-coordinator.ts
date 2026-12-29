/** Keep saved Portr routes registered independently of their upstream applications. */
import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { onParentTerminationSignal, withFileLock, withProcessLock } from "@dbx-tools/core";
import type { ProcessSupervisor } from "@dbx-tools/core";
import { log, sleep, toError } from "@dbx-tools/shared-core";
import getPort from "get-port";

import { type AuthGateApi, resolveAuthGateConfig, resolveJwtVerifier } from "../auth.ts";
import { resolveTunnelTransport } from "../clients.ts";
import {
  installPortr,
  type PortrConfig,
  type PortrInstallOptions,
  supervisePortr,
  writePortrConfig,
} from "../portr.ts";
import { startGateApp } from "./gate-app.ts";
import { startProxy } from "./gate-proxy.ts";
import {
  mergeSavedRoute,
  openTunnelStore,
  tunnelStoreConfig,
  type TunnelRoute,
  type TunnelSettings,
  type TunnelStore,
} from "./route-store.ts";
import {
  resolveTunnelOptions,
  type TunnelOptions,
  type ResolvedTunnelOptions,
} from "./tunnel-options.ts";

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

/** Each listener owns its identity policy. Session storage and signing keys remain shared. */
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
  const gates: AuthGateApi[] = [];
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
            await Promise.all(gates.map((gate) => gate.close()));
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
        // A route's own domain beats the shared option for managed routes.
        ...mergeSavedRoute(
          { ...options, publicDomain: route.publicDomain ?? options.publicDomain },
          route,
          settings,
        ),
        subdomain: route.subdomain,
        appPort: route.appPort,
        port,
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
    for (const [index, route] of routes.entries()) {
      const configuration = configurations[index];
      if (!configuration) throw new Error("Missing Portr route configuration");
      const resolved = routeOptions[index];
      if (!resolved) throw new Error("Missing route options");
      const publicDomain = `${configuration.subdomain}.${configuration.server}`;
      const gate = resolved.gate.insecure
        ? undefined
        : await startGateApp(
            { ...resolved.gateConfig, publicDomain, sqlitePath: options.sqlitePath ?? sqlitePath },
            { verifyJwt: verifiers[index] },
          );
      if (gate) gates.push(gate);
      proxyStops.push(
        await startProxy({
          publicPort: configuration.port,
          publicDomain,
          appPort: route.appPort,
          gate,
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
  await withFileLock(
    ["tunnel", "routes", storeConfig],
    () => followRoutes(storeConfig, intervalMs, options),
    { timeout: 0 },
  );
}

async function followRoutes(
  storeConfig: ReturnType<typeof tunnelStoreConfig>,
  intervalMs: number,
  options: TunnelOptions,
): Promise<void> {
  const store = await openTunnelStore(storeConfig);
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
      await store.close();
    }
  }
}
