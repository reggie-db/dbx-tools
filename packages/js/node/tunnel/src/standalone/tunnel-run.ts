/**
 * Operations behind the standalone tunnel commands: expose an existing port or
 * wrap a command without starting an AppKit app, and manage saved routes.
 *
 * @module
 */

import { rm } from "node:fs/promises";
import { onParentTerminationSignal, spawn } from "@dbx-tools/core";
import type { ChildProcessResult, ProcessSupervisor } from "@dbx-tools/core";
import { log, parseList } from "@dbx-tools/shared-core";
import getPort from "get-port";
import type { z } from "zod";

import { type AuthGateApi, resolveJwtVerifier } from "../auth.ts";
import { TunnelTransportSchema } from "../clients.ts";
import { installFrp, startFrpTunnel } from "../frp.ts";
import { installPortr, supervisePortr, writePortrConfig } from "../portr.ts";
import { startGateApp } from "./gate-app.ts";
import { startProxy } from "./gate-proxy.ts";
import { serveRoutes } from "./route-coordinator.ts";
import {
  mergeSavedRoute,
  openTunnelStore,
  tunnelStoreConfig,
  type TunnelRoute,
  TunnelRouteSchema,
  type TunnelStore,
} from "./route-store.ts";
import {
  resolveTunnelOptions,
  type TunnelCommandOptions,
  type TunnelRegisterOptionsSchema,
  type TunnelRouteStoreOptionsSchema,
  type TunnelServeOptionsSchema,
} from "./tunnel-options.ts";

const logger = log.logger("tunnel");

function requiredRouteStore(location: string | undefined): string {
  if (location) return location;
  throw new Error("--route-store is required");
}

async function savedOptions(raw: TunnelCommandOptions): Promise<TunnelCommandOptions> {
  if (!raw.routeStore || !raw.subdomain) return raw;
  const store = await openTunnelStore(tunnelStoreConfig(raw.routeStore));
  try {
    const route = await store.route(raw.subdomain);
    if (!route) {
      if (raw.appPort !== undefined) return raw;
      throw new Error(`No stored tunnel route for ${raw.subdomain}`);
    }
    return {
      ...raw,
      rewriteUpstreamHost: raw.rewriteUpstreamHost ?? route.rewriteUpstreamHost,
      appPort: raw.appPort ?? route.appPort,
      ...mergeSavedRoute(raw, route, await store.settings()),
    };
  } finally {
    await store.close();
  }
}

/**
 * Open the gate and the selected public tunnel, and stay up until stopped.
 * `command` names the application to wrap; without it `appPort` names a running one.
 */
export async function runTunnel(
  raw: TunnelCommandOptions,
  command: readonly string[],
): Promise<void> {
  const [executable, ...args] = command;
  const options = await savedOptions(raw);
  const resolved = resolveTunnelOptions(options);
  const clients: ProcessSupervisor[] = [];
  let app: ChildProcessResult | undefined;
  let gate: AuthGateApi | undefined;
  let stopProxy: (() => Promise<void>) | undefined;
  let portrConfigPath: string | undefined;
  let resolveDone!: () => void;
  const done = new Promise<void>((resolve) => {
    resolveDone = resolve;
  });
  const unsubscribe = onParentTerminationSignal(() => resolveDone());
  try {
    // Two upstream modes:
    //   - WRAP: a command after `--`. The wrapper spawns it on a private loopback
    //     port and is the only thing that talks to it.
    //   - ATTACH: no command, but `--app-port` names an already-running upstream
    //     (e.g. a local reverse proxy). The gate fronts it without spawning a
    //     child. This is what lets the gate sit on an interface in front of a
    //     separately-supervised stack.
    let appPort: number;
    if (executable) {
      appPort =
        resolved.appPort ?? (await getPort({ host: "127.0.0.1", exclude: [resolved.publicPort] }));
      app = spawn(executable, args, {
        env: {
          ...process.env,
          DATABRICKS_APP_PORT: String(appPort),
          PORT: String(appPort),
          HOST: "127.0.0.1",
        },
        stdin: "inherit",
        stdout: "inherit",
        stderr: "inherit",
        terminateTimeout: 10_000,
      });
      void app.on("exit", (code) => {
        process.exitCode = code ?? 1;
        resolveDone();
      });
      void app.on("error", () => {
        process.exitCode = 1;
        resolveDone();
      });
    } else if (resolved.appPort) {
      appPort = resolved.appPort;
      logger.info("attaching gate to existing upstream", { appPort });
    } else {
      throw new Error("no command given (pass it after `--`) and no --app-port to attach to");
    }

    if (appPort === resolved.publicPort) throw new Error("Upstream and proxy ports must differ");
    gate = resolved.gate.insecure
      ? undefined
      : await startGateApp({
          ...resolved.gateConfig,
          publicDomain:
            resolved.gate.publicDomain ??
            resolved.frp?.publicDomain ??
            `localhost:${resolved.publicPort}`,
          publicDomains: [
            ...resolved.gate.publicDomains,
            ...(resolved.frp ? [resolved.frp.publicDomain] : []),
          ],
        });
    if (!gate) logger.warn("running OPEN - no gate is in front of this tunnel");

    stopProxy = await startProxy({
      publicPort: resolved.publicPort,
      publicDomain: [
        ...resolved.gate.publicDomains,
        ...(resolved.frp ? [resolved.frp.publicDomain] : []),
        ...(resolved.portr ? [`${resolved.portr.subdomain}.${resolved.portr.server}`] : []),
      ],
      appPort,
      gate,
      forwardHeaders: resolved.gate.forwardHeaders,
      gatePaths: executable ? resolved.gate.gatePaths : ["/", ...resolved.gate.gatePaths],
      brandName: resolved.gate.brandName,
      passkeyNamePrefix: resolved.gate.passkeyNamePrefix,
      bindHosts: resolved.bindHosts,
      rewriteUpstreamHost: options.rewriteUpstreamHost,
    });

    if ((resolved.transport === "portr" || resolved.transport === "both") && resolved.portr) {
      const portrEnv = await installPortr();
      portrConfigPath = await writePortrConfig(resolved.portr, portrEnv);
      clients.push(supervisePortr(resolved.portr, portrEnv));
    }
    if ((resolved.transport === "frp" || resolved.transport === "both") && resolved.frp) {
      clients.push(await startFrpTunnel(resolved.frp));
    }
    if (!clients.length) {
      logger.info("no selected public tunnel is configured", {
        transport: resolved.transport,
        publicPort: resolved.publicPort,
      });
    }
    await done;
  } finally {
    unsubscribe();
    await Promise.allSettled(clients.map((client) => client.stop()));
    await Promise.allSettled([stopProxy?.(), gate?.close(), app?.shutdown()]);
    if (portrConfigPath) await rm(portrConfigPath, { force: true });
  }
}

/** Expose a running HTTP or WebSocket port without starting its application. */
export async function runTunnelHttp(options: TunnelCommandOptions, appPort: number): Promise<void> {
  const upstreamPort = TunnelRouteSchema.shape.appPort.parse(appPort);
  await runTunnel(
    {
      ...options,
      appPort: upstreamPort,
      port: options.port ?? (await getPort({ host: "127.0.0.1", exclude: [upstreamPort] })),
    },
    [],
  );
}

/** Resolve the configuration without starting anything, with tokens removed. */
export async function tunnelStatus(options: TunnelCommandOptions) {
  const resolved = resolveTunnelOptions(await savedOptions(options));
  await resolveJwtVerifier(resolved.gate);
  return {
    ...resolved,
    portr: resolved.portr
      ? { ...resolved.portr, tokenConfigured: !!resolved.portr.token, token: undefined }
      : undefined,
    frp: resolved.frp
      ? { ...resolved.frp, tokenConfigured: !!resolved.frp.token, token: undefined }
      : undefined,
  };
}

async function withRouteStore<T>(
  location: string | undefined,
  task: (store: TunnelStore) => Promise<T>,
): Promise<T> {
  const store = await openTunnelStore(tunnelStoreConfig(requiredRouteStore(location)));
  try {
    return await task(store);
  } finally {
    await store.close();
  }
}

/** Save an upstream port for the multi-route tunnel service. */
export function registerTunnelRoute(
  subdomain: string,
  appPort: number,
  options: z.output<typeof TunnelRegisterOptionsSchema>,
): Promise<void> {
  return withRouteStore(options.routeStore, async (store) => {
    const current = await store.route(subdomain);
    await store.put(
      TunnelRouteSchema.parse({
        subdomain,
        appPort,
        publicDomain: options.publicDomain,
        rewriteUpstreamHost: options.rewriteUpstreamHost,
        restrictTo: options.restrictTo?.flatMap((value) => parseList(value)) ?? current?.restrictTo,
      }),
    );
  });
}

/** Remove a saved route. */
export function unregisterTunnelRoute(
  subdomain: string,
  options: z.output<typeof TunnelRouteStoreOptionsSchema>,
): Promise<void> {
  return withRouteStore(options.routeStore, (store) =>
    store.delete(TunnelRouteSchema.shape.subdomain.parse(subdomain)),
  );
}

/** Saved routes in the selected store. */
export function listTunnelRoutes(
  options: z.output<typeof TunnelRouteStoreOptionsSchema>,
): Promise<TunnelRoute[]> {
  return withRouteStore(options.routeStore, (store) => store.routes());
}

/** Keep every saved route registered until stopped. */
export async function serveTunnelRoutes(
  options: z.output<typeof TunnelServeOptionsSchema>,
): Promise<void> {
  await serveRoutes(requiredRouteStore(options.routeStore), undefined, options);
}

/** Install the public tunnel client binaries for `portr`, `frp`, or `both`. */
export async function installTunnelClients(transport: string): Promise<void> {
  const parsed = TunnelTransportSchema.parse(transport);
  if (parsed === "portr" || parsed === "both") await installPortr();
  if (parsed === "frp" || parsed === "both") await installFrp();
}
