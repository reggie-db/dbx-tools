/**
 * Expose an existing HTTP port or wrap a command without starting an AppKit app.
 * Authentication policy, transport configuration, and client supervision come
 * from the same tunnel package used by the optional in-process AppKit adapter.
 *
 * @module
 */

import { rm } from "node:fs/promises";
import { addArgs, parseArgs } from "@dbx-tools/cli-args";
import { onParentTerminationSignal, spawn } from "@dbx-tools/core";
import type { ChildProcessResult } from "@dbx-tools/core";
import { log } from "@dbx-tools/shared-core";
import {
  startFrpTunnel,
  installFrp,
  resolveFrpConfig,
  resolveJwtVerifier,
  TunnelInterceptorOptionsSchema,
  TunnelTransportSchema,
  installPortr,
  writePortrConfig,
  supervisePortr,
  type ProcessSupervisor,
  type AuthGateApi,
} from "@dbx-tools/tunnel";
import { Command, CommanderError } from "commander";
import getPort from "get-port";
import { z } from "zod";

import { resolveTunnelOptions, TunnelOptionsSchema } from "./options.ts";
import { startProxy } from "./proxy.ts";
import { openTunnelStore, tunnelStoreConfig, TunnelRouteSchema } from "./store.ts";

const logger = log.logger("tunnel");
const RouteStoreOptionsSchema = TunnelOptionsSchema.pick({ routeStore: true });
const RegisterOptionsSchema = RouteStoreOptionsSchema.extend({
  publicDomain: TunnelOptionsSchema.shape.publicDomain.meta({ env: [] }),
  ...TunnelRouteSchema.pick({ rewriteUpstreamHost: true }).shape,
});
const ServeOptionsSchema = TunnelOptionsSchema.omit({
  port: true,
  appPort: true,
  bindHosts: true,
  gatePaths: true,
  subdomain: true,
  publicDomain: true,
  frpServer: true,
  frpPublicDomain: true,
  frpServerPort: true,
  frpProtocol: true,
  frpToken: true,
  frpProxyName: true,
});
const CommandOptionsSchema = TunnelOptionsSchema.extend({
  ...TunnelRouteSchema.pick({ rewriteUpstreamHost: true }).shape,
  ...TunnelInterceptorOptionsSchema.pick({ frpPath: true, frpStripPrefix: true }).shape,
});
type CommandOptions = z.output<typeof CommandOptionsSchema>;

function resolveCommandOptions(options: CommandOptions) {
  const resolved = resolveTunnelOptions(options);
  if (resolved.frp) {
    resolved.frp = resolveFrpConfig({
      ...resolved.frp,
      path: options.frpPath,
      stripPrefix: options.frpStripPrefix,
    });
  }
  return resolved;
}

function requiredRouteStore(location: string | undefined): string {
  if (location) return location;
  throw new CommanderError(1, "tunnel.route-store-required", "--route-store is required");
}

async function savedOptions(raw: CommandOptions): Promise<CommandOptions> {
  if (!raw.routeStore || !raw.subdomain) return raw;
  const store = await openTunnelStore(tunnelStoreConfig(raw.routeStore));
  try {
    const route = await store.route(raw.subdomain);
    if (!route) {
      if (raw.appPort !== undefined) return raw;
      throw new CommanderError(
        1,
        "tunnel.route-not-found",
        `No stored tunnel route for ${raw.subdomain}`,
      );
    }
    const settings = await store.settings();
    return {
      ...raw,
      rewriteUpstreamHost: raw.rewriteUpstreamHost ?? route.rewriteUpstreamHost,
      appPort: raw.appPort ?? route.appPort,
      publicDomain:
        raw.publicDomain ??
        route.publicDomain ??
        (raw.portrServer || settings.portrServer
          ? `${route.subdomain}.${raw.portrServer ?? settings.portrServer}`
          : undefined),
      allow: raw.allow ?? (settings.authAllow ? [settings.authAllow] : undefined),
      portrServer: raw.portrServer ?? settings.portrServer,
    };
  } finally {
    await store.close();
  }
}

async function run(raw: CommandOptions, command: readonly string[]): Promise<void> {
  const [executable, ...args] = command;
  const options = await savedOptions(raw);
  const resolved = resolveCommandOptions(options);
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
      throw new CommanderError(
        1,
        "tunnel.no-upstream",
        "no command given (pass it after `--`) and no --app-port to attach to",
      );
    }

    if (appPort === resolved.publicPort) throw new Error("Upstream and proxy ports must differ");
    gate = resolved.gate.insecure
      ? undefined
      : await (
          await import("./app.ts")
        ).startGateApp({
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

/** The `dbx tunnel` program. No side effects until parsed. */
export function buildProgram(name = "dbx tunnel"): Command {
  const program = addArgs(
    new Command()
      .name(name)
      .enablePositionalOptions()
      .description(
        "Expose a local HTTP port or command through a public tunnel and passwordless auth",
      ),
    CommandOptionsSchema,
  );

  // `run` is the DEFAULT action as well as a named subcommand, preserving the old
  // wrapper's ergonomics (`dbx tunnel --allow x -- bun src/server.ts`) while
  // leaving somewhere for `status` and `install` to live.
  program
    .argument("[command...]", "the command to wrap, after `--`")
    .action(async (command: string[]) => {
      await run(parseArgs(program, CommandOptionsSchema), command);
    });

  const runCommand = addArgs(
    program.command("run").description("Wrap a command (the default action)"),
    CommandOptionsSchema,
  );
  runCommand
    .argument("<command...>", "the command to wrap, after `--`")
    .action(async (command: string[]) => {
      await run(parseArgs(runCommand, CommandOptionsSchema), command);
    });

  const httpCommand = addArgs(
    program
      .command("http")
      .description("Expose an existing HTTP or WebSocket port without starting its application"),
    CommandOptionsSchema,
  );
  httpCommand.argument("<app-port>", "Local upstream port").action(async (appPort: string) => {
    const options = parseArgs(httpCommand, CommandOptionsSchema);
    const upstreamPort = TunnelRouteSchema.shape.appPort.parse(Number(appPort));
    await run(
      {
        ...options,
        appPort: upstreamPort,
        port: options.port ?? (await getPort({ host: "127.0.0.1", exclude: [upstreamPort] })),
      },
      [],
    );
  });

  // Worth its own command: the most common failure is a tunnel that silently
  // does nothing because no token or domain resolved, and this prints exactly
  // what would happen without starting anything.
  const statusCommand = addArgs(
    program.command("status").description("Resolve the configuration and print it"),
    CommandOptionsSchema,
  );
  statusCommand.action(async () => {
    const resolved = resolveCommandOptions(
      await savedOptions(parseArgs(statusCommand, CommandOptionsSchema)),
    );
    await resolveJwtVerifier(resolved.gate);
    process.stdout.write(
      `${JSON.stringify({ ...resolved, portr: resolved.portr ? { ...resolved.portr, tokenConfigured: !!resolved.portr.token, token: undefined } : undefined, frp: resolved.frp ? { ...resolved.frp, tokenConfigured: !!resolved.frp.token, token: undefined } : undefined }, null, 2)}\n`,
    );
  });

  const registerCommand = addArgs(
    program
      .command("register")
      .description("Save an upstream port for the multi-route tunnel service")
      .argument("<subdomain>", "Portr subdomain")
      .argument("<app-port>", "Local upstream port"),
    RegisterOptionsSchema,
  );
  registerCommand.action(async (subdomain: string, appPort: string) => {
    const options = parseArgs(registerCommand, RegisterOptionsSchema);
    const store = await openTunnelStore(tunnelStoreConfig(requiredRouteStore(options.routeStore)));
    try {
      await store.put(
        TunnelRouteSchema.parse({
          subdomain,
          appPort: Number(appPort),
          publicDomain: options.publicDomain,
          rewriteUpstreamHost: options.rewriteUpstreamHost,
        }),
      );
    } finally {
      await store.close();
    }
  });

  const unregisterCommand = addArgs(
    program
      .command("unregister")
      .description("Remove a saved Portr route")
      .argument("<subdomain>", "Portr subdomain"),
    RouteStoreOptionsSchema,
  );
  unregisterCommand.action(async (subdomain: string) => {
    const options = parseArgs(unregisterCommand, RouteStoreOptionsSchema);
    const store = await openTunnelStore(tunnelStoreConfig(requiredRouteStore(options.routeStore)));
    try {
      await store.delete(TunnelRouteSchema.shape.subdomain.parse(subdomain));
    } finally {
      await store.close();
    }
  });

  const routesCommand = addArgs(
    program.command("routes").description("List saved Portr routes"),
    RouteStoreOptionsSchema,
  );
  routesCommand.action(async () => {
    const options = parseArgs(routesCommand, RouteStoreOptionsSchema);
    const store = await openTunnelStore(tunnelStoreConfig(requiredRouteStore(options.routeStore)));
    try {
      process.stdout.write(`${JSON.stringify(await store.routes(), null, 2)}\n`);
    } finally {
      await store.close();
    }
  });

  const serveCommand = addArgs(
    program.command("serve").description("Keep every saved Portr route registered and retried"),
    ServeOptionsSchema,
  );
  serveCommand.action(async () => {
    const options = parseArgs(serveCommand, ServeOptionsSchema);
    await (
      await import("./routes.ts")
    ).serveRoutes(requiredRouteStore(options.routeStore), undefined, options);
  });

  program
    .command("install")
    .argument("[transport]", "portr, frp, or both", "portr")
    .description("Install public tunnel client binaries and exit")
    .action(async (transport: string) => {
      const parsed = TunnelTransportSchema.parse(transport);
      if (parsed === "portr" || parsed === "both") await installPortr();
      if (parsed === "frp" || parsed === "both") await installFrp();
    });

  return program;
}
