/** Commander entry point for the pure Node Lakebase proxy. */

import { addArgs, parseArgs, serializeArgs } from "@dbx-tools/cli-args";
import {
  buildConfiguredServiceCommand,
  type CliServiceCliDependencies,
  type CliServiceDefinition,
  type CliServiceInstallOptions,
} from "@dbx-tools/cli-service";
import { serviceTrayIcon } from "@dbx-tools/cli-service";
import { defineDatabricksService } from "@dbx-tools/cli-service/databricks";
import { waitForParentTerminationSignal } from "@dbx-tools/core";
import { connectionUrl } from "@dbx-tools/lakebase";
import { Command } from "commander";

import {
  LakebaseProxyOptionsSchema,
  LakebaseProxyUrlOptionsSchema,
  resolveLakebaseProxyOptions,
  type LakebaseProxyOptions,
} from "./options.ts";
import { LakebaseProxy } from "./proxy.ts";
import { PACKAGE_VERSION } from "../../index.ts";

/** Injectable service boundary for Lakebase proxy CLI composition and tests. */
export interface LakebaseProxyCliDependencies {
  readonly service?: CliServiceCliDependencies;
}

/** Build the tray-only Lakebase proxy service definition. */
export function lakebaseProxyServiceDefinition(
  options: LakebaseProxyOptions = {},
  serviceOptions: Pick<CliServiceInstallOptions, "waitForAuth"> = {},
): CliServiceDefinition {
  const resolved = resolveLakebaseProxyOptions(options);
  return defineDatabricksService(
    import.meta.url,
    "lakebase-proxy",
    serviceOptions,
    resolved.profile,
    {
      icon: serviceTrayIcon("lakebase"),
      command: { arguments: serializeArgs(resolved) },
    },
  );
}

/** Build the Lakebase proxy command-line program. */
export function buildProgram(
  name = "dbx lakebase-proxy",
  dependencies: LakebaseProxyCliDependencies = {},
): Command {
  const program = addArgs(
    new Command(name)
      .description("Run a loopback PostgreSQL proxy for Databricks Lakebase")
      .version(PACKAGE_VERSION)
      .enablePositionalOptions(),
    LakebaseProxyOptionsSchema,
  ).action(async () => {
    const proxy = new LakebaseProxy(parseArgs(program, LakebaseProxyOptionsSchema));
    await proxy.listen();
    await waitForParentTerminationSignal();
    await proxy.close();
  });

  const urlCommand = addArgs(
    program.command("url").description("Format a local PostgreSQL URL for a Lakebase target"),
    LakebaseProxyUrlOptionsSchema,
  ).action(() => {
    const options = parseArgs(urlCommand, LakebaseProxyUrlOptionsSchema);
    const target = options.target ?? options.lakebaseEndpoint!;
    process.stdout.write(`${connectionUrl(target, options.listen.host, options.listen.port)}\n`);
  });
  program.addCommand(
    buildConfiguredServiceCommand(
      lakebaseProxyServiceDefinition(),
      LakebaseProxyOptionsSchema,
      (options, serviceOptions) => lakebaseProxyServiceDefinition(options, serviceOptions),
      dependencies.service,
    ),
  );
  return program;
}
