/**
 * `tunnelInterceptor()` - the {@link Interceptor} that fronts an app with a public
 * portr and/or frp tunnel, consuming the {@link InterceptorContext} `@dbx-tools/appkit`'s
 * `createApp` hands it.
 *
 * The tunnel runs IN-PROCESS: the APP is the main process and hands this interceptor
 * its context, rather than a wrapper process spawning the app as a child. The
 * interceptor applies the computed workspace host, installs and launches portr on the
 * app's public port, and stops portr during an orderly AppKit shutdown.
 *
 * The passwordless GATE is a separate concern: it is the `authGate` AppKit plugin,
 * which registers the login routes + a gating middleware on the app's own server.
 * Register it in the app's `plugins` for gated traffic. This interceptor is only
 * the portr half - "update the host, run portr" - the smallest useful unit.
 *
 * @module
 */

import type { Interceptor, InterceptorContext } from "@dbx-tools/appkit";
import { boolean } from "@dbx-tools/core";
import { log, toError, toNumber, tcpPortOrZeroSchema } from "@dbx-tools/shared-core";
import { z } from "zod";
import { TUNNEL_CONFIG } from "./_config.ts";
import { installFrp, resolveFrpConfig, superviseFrp, writeFrpConfig } from "./frp.ts";
import { startPathProxy } from "./path-proxy.ts";
import { installPortr, resolvePortrConfig, supervisePortr, writePortrConfig } from "./portr.ts";

const logger = log.logger("tunnel:interceptor");

const text = (description: string) => z.string().trim().min(1).optional().describe(description);
const port = (description: string) => tcpPortOrZeroSchema.optional().describe(description);

export const TunnelTransportSchema = z
  .enum(["portr", "frp", "both"])
  .describe("Public tunnel clients supported by the interceptor and CLI.");

export const TunnelInterceptorOptionsSchema = z
  .object({
    transport: TunnelTransportSchema.optional().describe("Public tunnel transport."),
    publicDomain: text("Public tunnel host."),
    subdomain: text("Portr subdomain."),
    portrSshUrl: text("Portr SSH control endpoint."),
    port: port("Public listener port."),
    frpServer: text("FRP control host."),
    frpPublicDomain: text("FRP public HTTP host."),
    frpServerPort: port("FRP control port."),
    frpProtocol: text("FRP transport protocol."),
    frpToken: text("FRP authentication token."),
    frpProxyName: text("FRP proxy registration name."),
    frpPath: text("FRP path location."),
    frpStripPrefix: z.boolean().optional().describe("Strip the FRP path before forwarding."),
  })
  .strict()
  .describe("Tunnel interceptor options.");

export type TunnelTransport = z.infer<typeof TunnelTransportSchema>;

export type TunnelInterceptorOptions = z.input<typeof TunnelInterceptorOptionsSchema>;

/**
 * Exact environment flag set by `tunnelDevService` when a development supervisor
 * already runs the tunnel clients. The interceptor then starts none of its own.
 */
export const TUNNEL_CLIENT_EXTERNAL_ENV = "TUNNEL_CLIENT_EXTERNAL";

/** A started tunnel client and anything it owns, such as an FRP path proxy. */
export interface TunnelClient {
  stop(): void | Promise<void>;
}

interface TunnelRuntime {
  startPortr(config: NonNullable<ReturnType<typeof resolvePortrConfig>>): Promise<TunnelClient>;
  startFrp(config: NonNullable<ReturnType<typeof resolveFrpConfig>>): Promise<TunnelClient>;
}

const defaultRuntime: TunnelRuntime = {
  async startPortr(config) {
    const portrEnv = await installPortr();
    await writePortrConfig(config, portrEnv);
    return supervisePortr(config, portrEnv);
  },
  async startFrp(config) {
    const pathProxy =
      config.stripPrefix && config.path !== "/"
        ? await startPathProxy(config.targetPort, config.path)
        : undefined;
    if (pathProxy) config.targetPort = pathProxy.port;
    const frpEnv = await installFrp();
    const configPath = await writeFrpConfig(config, frpEnv);
    const supervisor = superviseFrp(config, frpEnv, configPath);
    return {
      async stop() {
        await Promise.all([supervisor.stop(), pathProxy?.close()]);
      },
    };
  },
};

/** Resolve and validate the tunnel transport selector. */
export function resolveTunnelTransport(transport?: string): TunnelTransport {
  const resolved = transport ?? process.env.TUNNEL_TRANSPORT ?? "portr";
  return TunnelTransportSchema.parse(resolved);
}

/** Resolve the public port portr should target: explicit, else the Apps contract. */
export function resolvePublicPort(port?: number): number {
  return port ?? toNumber(process.env.DATABRICKS_APP_PORT) ?? 8000;
}

/** Whether a development supervisor already owns this environment's tunnel clients. */
export function tunnelClientExternal(): boolean {
  return boolean(undefined, TUNNEL_CLIENT_EXTERNAL_ENV, TUNNEL_CONFIG) ?? false;
}

/**
 * Start every configured tunnel client for `transport` against `port`. Returns one
 * pending start per configured client, empty when none is configured.
 */
export function startTunnelClients(
  options: TunnelInterceptorOptions,
  transport: TunnelTransport,
  port: number,
  runtime: TunnelRuntime = defaultRuntime,
): Array<Promise<TunnelClient>> {
  const starts: Array<Promise<TunnelClient>> = [];
  if (transport === "portr" || transport === "both") {
    const portrConfig = resolvePortrConfig({
      publicDomain: options.publicDomain,
      subdomain: options.subdomain,
      sshUrl: options.portrSshUrl,
      port,
    });
    if (portrConfig) {
      starts.push(runtime.startPortr(portrConfig));
    } else {
      logger.info("portr not configured (requires PORTR_TOKEN and TUNNEL_PUBLIC_DOMAIN)");
    }
  }
  if (transport === "frp" || transport === "both") {
    const frpConfig = resolveFrpConfig({
      publicDomain: options.frpPublicDomain,
      server: options.frpServer,
      serverPort: options.frpServerPort,
      protocol: options.frpProtocol,
      token: options.frpToken,
      proxyName: options.frpProxyName,
      path: options.frpPath,
      stripPrefix: options.frpStripPrefix,
      port,
    });
    if (frpConfig) {
      starts.push(runtime.startFrp(frpConfig));
    } else {
      logger.info("frp not configured (requires TUNNEL_PUBLIC_DOMAIN)");
    }
  }
  return starts;
}

/**
 * Build the tunnel {@link Interceptor}. Pass it to `createApp({ interceptor })`.
 *
 * A no-op (logs and returns) when none of the selected tunnel clients resolve
 * usable configuration, so an app can register it unconditionally.
 *
 * @example
 * import { appkit } from "@dbx-tools/appkit";
 * import { tunnelInterceptor } from "@dbx-tools/tunnel";
 *
 * await appkit.createApp({
 *   plugins: [server({ host, staticPath })],
 *   interceptor: tunnelInterceptor(),
 * });
 */
export function tunnelInterceptor(
  options: TunnelInterceptorOptions = {},
  runtime: TunnelRuntime = defaultRuntime,
): Interceptor {
  return async (ctx: InterceptorContext): Promise<void> => {
    if (ctx.env.databricksHost) {
      process.env.DATABRICKS_HOST ??= ctx.env.databricksHost;
    }

    if (tunnelClientExternal()) {
      logger.info("tunnel clients are owned by the development supervisor; starting none here");
      return;
    }
    const port = resolvePublicPort(options.port);
    const transport = resolveTunnelTransport(options.transport);
    const initializers = startTunnelClients(options, transport, port, runtime);
    if (!initializers.length) return;
    const auxiliaries: TunnelClient[] = [];
    let stopped = false;
    let stopping: Promise<void> | undefined;
    const stop = () => {
      stopped = true;
      stopping ??= Promise.all(auxiliaries.map((auxiliary) => auxiliary.stop())).then(
        () => undefined,
      );
      return stopping;
    };
    ctx.onLifecycle("shutdown", stop);
    void Promise.allSettled(initializers).then(async (results) => {
      for (const result of results) {
        if (result.status === "rejected") {
          logger.error("tunnel failed to start", {
            error: toError(result.reason),
          });
          continue;
        }
        if (stopped) await result.value.stop();
        else auxiliaries.push(result.value);
      }
      if (!stopped && auxiliaries.length) {
        logger.info(`tunnel client started: ${transport} -> :${port}`);
      }
    });
    logger.info(`tunnel initialization scheduled: ${transport} -> :${port}`);
  };
}
