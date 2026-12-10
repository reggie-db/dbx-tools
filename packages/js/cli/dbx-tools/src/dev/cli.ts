/**
 * Local package discovery, Bun linking, and development supervision commands.
 *
 * @module
 */

import { addArgs, parseArgs, serializeArgs } from "@dbx-tools/cli-args";
import { bunExecutable, spawnSync } from "@dbx-tools/core";
import {
  DEV_LINK_OPTIONS_ENV,
  DevLinkOptionsSchema,
  type DevLinkOptions,
} from "@dbx-tools/dev/link";
import {
  discoverPackages,
  packageDiscoveryCachePath,
  PackageDiscoveryOptionsSchema,
} from "@dbx-tools/dev/packages";
import { DevWatchOptionsSchema, main as runDevWatch } from "@dbx-tools/dev/watch";
import { Command } from "commander";
import { childEnv } from "../bun.ts";

function addPackagesCommand(program: Command): void {
  const command = addArgs(
    new Command("packages").description("Inspect or refresh the local package index"),
    PackageDiscoveryOptionsSchema,
  );
  command.action(async () => {
    const options = parseArgs(command, PackageDiscoveryOptionsSchema);
    const snapshot = await discoverPackages(options);
    process.stdout.write(
      `${JSON.stringify({ cachePath: packageDiscoveryCachePath(options), ...snapshot }, null, 2)}\n`,
    );
  });
  program.addCommand(command);
}

function addLinkCommand(program: Command): void {
  const command = addArgs(
    new Command("link")
      .description("Run Bun with exact local package mappings preloaded")
      .enablePositionalOptions()
      .passThroughOptions()
      .argument("<bunArgs...>", "arguments forwarded to Bun after the preload"),
    DevLinkOptionsSchema,
  );
  command.action((bunArgs: string[]) => {
    const options: DevLinkOptions = parseArgs(command, DevLinkOptionsSchema);
    if (process.env.NODE_ENV !== "development") {
      throw new Error("dbx dev link requires NODE_ENV=development");
    }
    if (!options.devLink) {
      throw new Error("dbx dev link is disabled by the resolved devLink option");
    }
    const preload = Bun.resolveSync("@dbx-tools/dev/register", import.meta.dir);
    const result = spawnSync(bunExecutable(), ["--preload", preload, ...bunArgs], {
      cwd: process.cwd(),
      env: childEnv({
        NODE_ENV: "development",
        [DEV_LINK_OPTIONS_ENV]: JSON.stringify(options),
      }),
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
      check: false,
    });
    if (result.exitCode !== 0) process.exitCode = result.exitCode;
  });
  program.addCommand(command);
}

function addWatchCommand(program: Command): void {
  const command = addArgs(
    new Command("watch")
      .description("Run a command under the development supervisor")
      .enablePositionalOptions()
      .passThroughOptions()
      .argument("<command...>", "command and arguments to supervise"),
    DevWatchOptionsSchema,
  );
  command.action(async (childCommand: string[]) => {
    const options = parseArgs(command, DevWatchOptionsSchema);
    await runDevWatch([...serializeArgs(options), ...childCommand]);
  });
  program.addCommand(command);
}

/** Build the `dbx dev` command group. */
export function buildProgram(name = "dev"): Command {
  const program = new Command(name).description(
    "Discover, link, and supervise local development packages",
  );
  addPackagesCommand(program);
  addLinkCommand(program);
  addWatchCommand(program);
  return program;
}
