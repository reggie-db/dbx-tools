/**
 * `dbx tunnel` command declarations. `@dbx-tools/tunnel/standalone` owns the
 * options, the gate proxy, the route store, and every operation.
 *
 * @module
 */

import { addArgs, parseArgs } from "@dbx-tools/cli-args";
import {
  installTunnelClients,
  listTunnelRoutes,
  registerTunnelRoute,
  runTunnel,
  runTunnelHttp,
  serveTunnelRoutes,
  TunnelCommandOptionsSchema,
  TunnelRegisterOptionsSchema,
  TunnelRouteStoreOptionsSchema,
  TunnelServeOptionsSchema,
  tunnelStatus,
  unregisterTunnelRoute,
} from "@dbx-tools/tunnel/standalone";
import { Command } from "commander";

function writeJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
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
    TunnelCommandOptionsSchema,
  );

  // `run` is the DEFAULT action as well as a named subcommand, preserving the old
  // wrapper's ergonomics (`dbx tunnel --allow x -- bun src/server.ts`) while
  // leaving somewhere for `status` and `install` to live.
  program
    .argument("[command...]", "the command to wrap, after `--`")
    .action(async (command: string[]) => {
      await runTunnel(parseArgs(program, TunnelCommandOptionsSchema), command);
    });

  const runCommand = addArgs(
    program.command("run").description("Wrap a command (the default action)"),
    TunnelCommandOptionsSchema,
  );
  runCommand
    .argument("<command...>", "the command to wrap, after `--`")
    .action(async (command: string[]) => {
      await runTunnel(parseArgs(runCommand, TunnelCommandOptionsSchema), command);
    });

  const httpCommand = addArgs(
    program
      .command("http")
      .description("Expose an existing HTTP or WebSocket port without starting its application"),
    TunnelCommandOptionsSchema,
  );
  httpCommand.argument("<app-port>", "Local upstream port").action(async (appPort: string) => {
    await runTunnelHttp(parseArgs(httpCommand, TunnelCommandOptionsSchema), Number(appPort));
  });

  // Worth its own command: the most common failure is a tunnel that silently
  // does nothing because no token or domain resolved, and this prints exactly
  // what would happen without starting anything.
  const statusCommand = addArgs(
    program.command("status").description("Resolve the configuration and print it"),
    TunnelCommandOptionsSchema,
  );
  statusCommand.action(async () => {
    writeJson(await tunnelStatus(parseArgs(statusCommand, TunnelCommandOptionsSchema)));
  });

  const registerCommand = addArgs(
    program
      .command("register")
      .description("Save an upstream port for the multi-route tunnel service")
      .argument("<subdomain>", "Portr subdomain")
      .argument("<app-port>", "Local upstream port"),
    TunnelRegisterOptionsSchema,
  );
  registerCommand.action(async (subdomain: string, appPort: string) => {
    await registerTunnelRoute(
      subdomain,
      Number(appPort),
      parseArgs(registerCommand, TunnelRegisterOptionsSchema),
    );
  });

  const unregisterCommand = addArgs(
    program
      .command("unregister")
      .description("Remove a saved Portr route")
      .argument("<subdomain>", "Portr subdomain"),
    TunnelRouteStoreOptionsSchema,
  );
  unregisterCommand.action(async (subdomain: string) => {
    await unregisterTunnelRoute(
      subdomain,
      parseArgs(unregisterCommand, TunnelRouteStoreOptionsSchema),
    );
  });

  const routesCommand = addArgs(
    program.command("routes").description("List saved Portr routes"),
    TunnelRouteStoreOptionsSchema,
  );
  routesCommand.action(async () => {
    writeJson(await listTunnelRoutes(parseArgs(routesCommand, TunnelRouteStoreOptionsSchema)));
  });

  const serveCommand = addArgs(
    program.command("serve").description("Keep every saved Portr route registered and retried"),
    TunnelServeOptionsSchema,
  );
  serveCommand.action(async () => {
    await serveTunnelRoutes(parseArgs(serveCommand, TunnelServeOptionsSchema));
  });

  program
    .command("install")
    .argument("[transport]", "portr, frp, or both", "portr")
    .description("Install public tunnel client binaries and exit")
    .action(installTunnelClients);

  return program;
}
