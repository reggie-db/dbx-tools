/**
 * Unified local package linking and development supervision command.
 *
 * @module
 */

import { basename } from "node:path";
import { addArgs, parseArgs } from "@dbx-tools/cli-args";
import { bunExecutable, spawn } from "@dbx-tools/core";
import { Command } from "commander";
import { DevCommandOptionsSchema } from "./command-options.ts";
import {
  DEV_LINK_OPTIONS_ENV,
  DevLinkOptionsSchema,
  DevLinkPreloadOptionsSchema,
  type DevLinkOptions,
} from "./link/options.ts";
import {
  discoverPackages,
  packageDiscoveryCachePath,
} from "./packages/discovery.ts";
import { PackageDiscoveryOptionsSchema } from "./packages/options.ts";
import {
  DevWatchOptionsSchema,
  runDevWatch,
  type DevWatchOptions,
  type DevWatchResolvedOptions,
} from "./watch/supervisor.ts";

/** Process launch hooks used by the command boundary and its tests. */
export interface DevCommandDependencies {
  /** Resolve the Bun executable used for a bare `bun` command. */
  readonly bunExecutable?: () => string;
  /** Resolve the installed preload without depending on a linked package mapping. */
  readonly resolvePreload?: () => string;
  /** Run one foreground command and return its exit code. */
  readonly runCommand?: (
    command: string,
    args: readonly string[],
    options: { readonly cwd: string; readonly env: NodeJS.ProcessEnv },
  ) => Promise<number>;
  /** Run the development supervisor around one resolved command. */
  readonly runWatch?: (options: DevWatchOptions, cwd: string) => Promise<void>;
}

interface PreparedCommand {
  readonly command: readonly [string, ...string[]];
  readonly env: NodeJS.ProcessEnv;
}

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

function bunCommand(command: string, resolvedBun: string): boolean {
  if (command === resolvedBun) return true;
  const name = basename(command).toLowerCase();
  return name === "bun" || name === "bun.exe";
}

function preloadArguments(args: readonly string[], preload: string): string[] {
  const runIndex = args.indexOf("run");
  if (runIndex < 0) return ["--preload", preload, ...args];
  return [
    ...args.slice(0, runIndex + 1),
    "--preload",
    preload,
    ...args.slice(runIndex + 1),
  ];
}

/**
 * Add the development preload to an actual backend Bun command.
 *
 * The preload is inserted after a literal `run` subcommand because Bun parses
 * run-specific options there. Package scripts which start another Bun process
 * do not inherit the plugin and should pass the backend entrypoint directly.
 */
export function prepareDevCommand(
  command: readonly string[],
  link: boolean,
  linkOptions: DevLinkOptions,
  dependencies: DevCommandDependencies = {},
): PreparedCommand {
  if (command.length === 0) throw new Error("dbx dev requires a command after --");
  const [executable, ...args] = command;
  if (!link) {
    return {
      command: [executable!, ...args],
      env: { ...process.env },
    };
  }
  if (process.env.NODE_ENV !== "development") {
    throw new Error("dbx dev --link requires NODE_ENV=development");
  }
  const resolvedBun = dependencies.bunExecutable?.() ?? bunExecutable();
  if (!bunCommand(executable!, resolvedBun)) {
    throw new Error("dbx dev --link requires a Bun command after --");
  }
  const preload =
    dependencies.resolvePreload?.() ??
    Bun.resolveSync("@dbx-tools/dev/register", import.meta.dir);
  const serialized = DevLinkPreloadOptionsSchema.parse({
    ...linkOptions,
    link: true,
  });
  return {
    command: [resolvedBun, ...preloadArguments(args, preload)],
    env: {
      ...process.env,
      NODE_ENV: "development",
      [DEV_LINK_OPTIONS_ENV]: JSON.stringify(serialized),
    },
  };
}

async function defaultRunCommand(
  command: string,
  args: readonly string[],
  options: { readonly cwd: string; readonly env: NodeJS.ProcessEnv },
): Promise<number> {
  const result = await spawn(command, [...args], {
    cwd: options.cwd,
    env: options.env,
    stdin: "inherit",
    stdout: "inherit",
    stderr: "inherit",
    check: false,
  });
  return result.exitCode;
}

/** Build the unified `dbx dev` / `dbx-dev` command. */
export function buildProgram(
  name = "dbx-dev",
  dependencies: DevCommandDependencies = {},
): Command {
  const program = new Command(name)
    .description("Discover local packages, link a backend Bun command, and supervise changes")
    .usage("[options] [packages] -- <actual command...>")
    .enablePositionalOptions()
    .passThroughOptions()
    .argument("[command...]", "actual command and arguments, specified after --")
    .showHelpAfterError();

  addArgs(program, DevCommandOptionsSchema);
  addArgs(program, DevLinkOptionsSchema, { flagPrefix: "link" });
  addArgs(program, DevWatchOptionsSchema, { flagPrefix: "watch" });
  addPackagesCommand(program);

  program.action(async (command: string[]) => {
    if (command.length === 0) {
      program.outputHelp();
      return;
    }
    const activation = parseArgs(program, DevCommandOptionsSchema);
    const linkOptions = activation.link
      ? parseArgs(program, DevLinkOptionsSchema)
      : DevLinkOptionsSchema.parse({});
    const prepared = prepareDevCommand(command, activation.link, linkOptions, dependencies);
    const cwd = process.cwd();
    if (activation.watch) {
      const watchOptions: DevWatchResolvedOptions = parseArgs(program, DevWatchOptionsSchema);
      const watch = dependencies.runWatch ?? runDevWatch;
      await watch({ ...watchOptions, command: prepared.command, env: prepared.env }, cwd);
      return;
    }
    const run = dependencies.runCommand ?? defaultRunCommand;
    const [executable, ...args] = prepared.command;
    const exitCode = await run(executable, args, { cwd, env: prepared.env });
    if (exitCode !== 0) process.exitCode = exitCode;
  });

  return program;
}

/** Parse and run the unified development command. */
export async function main(args: readonly string[] = process.argv.slice(2)): Promise<void> {
  await buildProgram().parseAsync([...args], { from: "user" });
}
