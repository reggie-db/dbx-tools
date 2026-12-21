/** AppKit lifecycle integration for the framework-neutral tunnel clients. */
import type { Interceptor, InterceptorContext } from "@dbx-tools/appkit";
import type { ProcessSupervisor } from "@dbx-tools/core";
import { log, toError } from "@dbx-tools/shared-core";
import {
  resolvePublicPort,
  resolveTunnelTransport,
  startTunnelClients,
  type TunnelInterceptorOptions,
} from "@dbx-tools/tunnel";

const logger = log.logger("tunnel:interceptor");

/**
 * Build the tunnel {@link Interceptor}. Pass it to `createApp({ interceptor })`.
 *
 * A no-op (logs and returns) when none of the selected tunnel clients resolve
 * usable configuration, so an app can register it unconditionally.
 *
 * @example
 * import { appkit } from "@dbx-tools/appkit";
 * import { tunnelInterceptor } from "@dbx-tools/appkit-tunnel";
 *
 * await appkit.createApp({
 *   plugins: [server({ host, staticPath })],
 *   interceptor: tunnelInterceptor(),
 * });
 */
export function tunnelInterceptor(
  options: TunnelInterceptorOptions = {},
  runtime?: Parameters<typeof startTunnelClients>[3],
): Interceptor {
  return async (ctx: InterceptorContext): Promise<void> => {
    if (ctx.env.databricksHost) {
      process.env.DATABRICKS_HOST ??= ctx.env.databricksHost;
    }

    const port = resolvePublicPort(options.port);
    const transport = resolveTunnelTransport(options.transport);
    const initializers = startTunnelClients(options, transport, port, runtime);
    if (!initializers.length) return;
    const auxiliaries: ProcessSupervisor[] = [];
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
