/**
 * `tunnelDevService()` - run the public tunnel clients in the development
 * supervisor instead of in the backend, so a backend restart does not release
 * and re-register the public hostname.
 *
 * Select it with `dev:watch --watch-service @dbx-tools/tunnel#tunnelDevService`
 * (or `DEV_WATCH_SERVICE`). The clients target the supervisor's pinned backend
 * port, and every backend start receives `TUNNEL_CLIENT_EXTERNAL=true`, which
 * makes `tunnelInterceptor()` start no clients of its own. The `authGate`
 * plugin keeps running in the backend, so authentication is unchanged.
 *
 * @module
 */

import type { DevService, DevServiceHandle } from "@dbx-tools/core";
import { log, toError } from "@dbx-tools/shared-core";
import {
  TUNNEL_CLIENT_EXTERNAL_ENV,
  resolvePublicPort,
  resolveTunnelTransport,
  startTunnelClients,
  type TunnelClient,
  type TunnelInterceptorOptions,
} from "./interceptor.ts";

const logger = log.logger("tunnel:dev-service");

/**
 * Build a development service that owns the configured tunnel clients for the
 * supervisor's lifetime. Resolves to no handle when no client is configured, so
 * it can be selected unconditionally.
 */
export function tunnelDevService(
  options: TunnelInterceptorOptions = {},
  runtime?: Parameters<typeof startTunnelClients>[3],
): DevService {
  return {
    name: "tunnel",
    async start(context): Promise<DevServiceHandle | undefined> {
      if (context.signal.aborted) return undefined;
      const port = options.port ?? context.appPort ?? resolvePublicPort();
      const transport = resolveTunnelTransport(options.transport);
      const results = await Promise.allSettled(
        startTunnelClients(options, transport, port, runtime),
      );
      const clients: TunnelClient[] = [];
      for (const result of results) {
        if (result.status === "fulfilled") clients.push(result.value);
        else logger.error("tunnel failed to start", { error: toError(result.reason) });
      }
      if (!clients.length) return undefined;
      let stopping: Promise<void> | undefined;
      const stop = (): Promise<void> =>
        (stopping ??= Promise.all(clients.map((client) => client.stop())).then(() => undefined));
      if (context.signal.aborted) {
        await stop();
        return undefined;
      }
      logger.info(`tunnel client started for the development session: ${transport} -> :${port}`);
      return { env: { [TUNNEL_CLIENT_EXTERNAL_ENV]: "true" }, stop };
    },
  };
}
