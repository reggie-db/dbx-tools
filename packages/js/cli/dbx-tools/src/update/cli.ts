/** Global `@dbx-tools/cli` upgrade. */

import { addArgs, parseArgs } from "@dbx-tools/cli-args";
import { bunExecutable, npmRegistry, projectUtils, spawn } from "@dbx-tools/core";
import { Command } from "commander";

import { UpdateOptionsSchema, type ResolvedUpdateOptions } from "./options.ts";
import { PACKAGE_IDENTIFIER } from "../../index.ts";

/** Replaceable boundaries for the global CLI installation. */
export interface UpdateDependencies {
  readonly bun: typeof bunExecutable;
  readonly registry: () => string | undefined;
  readonly spawn: typeof spawn;
  readonly writeLine: (line: string) => void;
}

const DEFAULT_DEPENDENCIES: UpdateDependencies = {
  bun: bunExecutable,
  registry: () => npmRegistry(null, { overrideOnly: true, envVars: true })?.toString(),
  spawn,
  writeLine: (line) => {
    process.stdout.write(`${line}\n`);
  },
};

/** Install the selected `@dbx-tools/cli` version globally from the corporate registry. */
export async function runUpdate(
  options: ResolvedUpdateOptions,
  overrides: Partial<UpdateDependencies> = {},
): Promise<number> {
  const dependencies = { ...DEFAULT_DEPENDENCIES, ...overrides };
  const registry = projectUtils.requireCorporateNpmRegistry(dependencies.registry());
  const specifier = `${PACKAGE_IDENTIFIER}@${options.version}`;
  const installed = await dependencies.spawn(
    dependencies.bun(),
    ["add", "--global", "--registry", registry, specifier],
    {
      env: { ...process.env, npm_config_registry: registry, NPM_CONFIG_REGISTRY: registry },
      stdin: "ignore",
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  if (installed.exitCode !== 0) return installed.exitCode;
  dependencies.writeLine(
    `Installed ${specifier} globally. The next dbx opencode launch applies the new OpenCode plugins.`,
  );
  return 0;
}

/** Injectable command boundary for parser tests. */
export interface UpdateCliDependencies {
  readonly run: (options: ResolvedUpdateOptions) => Promise<number>;
  readonly setExitCode: (exitCode: number) => void;
}

const DEFAULT_CLI_DEPENDENCIES: UpdateCliDependencies = {
  run: (options) => runUpdate(options),
  setExitCode: (exitCode) => {
    process.exitCode = exitCode;
  },
};

/** Build `dbx update` without installing anything. */
export function buildProgram(
  name = "dbx update",
  dependencies: UpdateCliDependencies = DEFAULT_CLI_DEPENDENCIES,
): Command {
  const program = addArgs(
    new Command()
      .name(name)
      .description("Upgrade the globally installed dbx CLI")
      .showHelpAfterError(),
    UpdateOptionsSchema,
    { sources: "env" },
  );
  program.action(async () => {
    const exitCode = await dependencies.run(
      parseArgs(program, UpdateOptionsSchema, { sources: "env" }),
    );
    if (exitCode !== 0) dependencies.setExitCode(exitCode);
  });
  return program;
}
