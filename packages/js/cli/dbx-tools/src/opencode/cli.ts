/**
 * Lazy `dbx opencode` command.
 *
 * @module
 */

import { addArgs, parseArgs } from "@dbx-tools/cli-args";
import type { runOpenCode } from "@dbx-tools/opencode";
import { OpenCodeOptionsSchema } from "@dbx-tools/opencode/options";
import { Command } from "commander";

/** Injectable launcher boundary for parser tests and embedding. */
export interface OpenCodeCliDependencies {
  readonly run: typeof runOpenCode;
  readonly setExitCode: (exitCode: number) => void;
}

const DEFAULT_DEPENDENCIES: OpenCodeCliDependencies = {
  run: async (input) => (await import("@dbx-tools/opencode")).runOpenCode(input),
  setExitCode: (exitCode) => {
    process.exitCode = exitCode;
  },
};

/** Build the lazy native OpenCode command without installing or launching it. */
export function buildProgram(
  name = "dbx opencode",
  dependencies: OpenCodeCliDependencies = DEFAULT_DEPENDENCIES,
): Command {
  const program = addArgs(
    new Command()
      .name(name)
      .description("Run native OpenCode with Databricks models and AI Decide routing")
      .argument(
        "[opencodeArgs...]",
        "Arguments and unknown flags forwarded to OpenCode. Separate wrapper options with --",
      )
      .allowUnknownOption()
      .passThroughOptions()
      .allowExcessArguments()
      .showHelpAfterError(),
    OpenCodeOptionsSchema,
  );
  program.action(async (opencodeArgs: string[]) => {
    const exitCode = await dependencies.run({
      cwd: process.cwd(),
      codeArgs: opencodeArgs,
      options: parseArgs(program, OpenCodeOptionsSchema),
    });
    if (exitCode !== 0) dependencies.setExitCode(exitCode);
  });
  return program;
}

/** Parse argv and run native OpenCode. */
export async function runCli(argv: string[]): Promise<void> {
  await buildProgram().parseAsync(argv);
}
