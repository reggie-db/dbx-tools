/**
 * Lazy `dbx code` command.
 *
 * @module
 */

import { addArgs, parseArgs } from "@dbx-tools/cli-args";
import { Command } from "commander";

import { CodeCliOptionsSchema } from "./options.ts";
import { runCode } from "./runtime.ts";

/** Injectable launcher boundary for parser tests and embedding. */
export interface CodeCliDependencies {
  readonly run: typeof runCode;
  readonly setExitCode: (exitCode: number) => void;
}

const DEFAULT_DEPENDENCIES: CodeCliDependencies = {
  run: runCode,
  setExitCode: (exitCode) => {
    process.exitCode = exitCode;
  },
};

/** Build the lazy native OpenCode command without installing or launching it. */
export function buildProgram(
  name = "dbx code",
  dependencies: CodeCliDependencies = DEFAULT_DEPENDENCIES,
): Command {
  const program = addArgs(
    new Command()
      .name(name)
      .description("Run native OpenCode with Databricks models and AI Decide routing")
      .argument(
        "[codeArgs...]",
        "Arguments and unknown flags forwarded to OpenCode. Separate wrapper options with --",
      )
      .allowUnknownOption()
      .passThroughOptions()
      .allowExcessArguments()
      .showHelpAfterError(),
    CodeCliOptionsSchema,
  );
  program.action(async (codeArgs: string[]) => {
    const exitCode = await dependencies.run({
      cwd: process.cwd(),
      codeArgs,
      options: parseArgs(program, CodeCliOptionsSchema),
    });
    if (exitCode !== 0) dependencies.setExitCode(exitCode);
  });
  return program;
}

/** Parse argv and run native OpenCode. */
export async function runCli(argv: string[]): Promise<void> {
  await buildProgram().parseAsync(argv);
}
