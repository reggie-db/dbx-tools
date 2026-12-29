/**
 * Managed `dbx genie` command.
 *
 * @module
 */

import { addArgs, parseArgs } from "@dbx-tools/cli-args";
import { resolveServicePackageBin } from "@dbx-tools/cli-service";
import {
  GenieCodeOptionsSchema,
  runGenieCode,
  type RunGenieCodeOptions,
} from "@dbx-tools/genie-code";
import { Command } from "commander";

/** Injectable managed Genie execution boundary for parser tests and embedding. */
export interface GenieCodeCliDependencies {
  run(input: RunGenieCodeOptions): Promise<void>;
}

const DEFAULT_DEPENDENCIES: GenieCodeCliDependencies = {
  run: (input) =>
    runGenieCode(input, {
      gatewayBin: resolveServicePackageBin(import.meta.url, "dbx-model-gateway"),
      runnerBin: resolveServicePackageBin(import.meta.url, "dbx-genie"),
    }),
};

/** Build the managed Genie Code command without executing it. */
export function buildProgram(
  name = "dbx genie",
  dependencies: GenieCodeCliDependencies = DEFAULT_DEPENDENCIES,
): Command {
  const program = addArgs(
    new Command()
      .name(name)
      .description("Run Genie Code through an authenticated local Databricks model gateway")
      .argument(
        "[genieArgs...]",
        "Arguments and unknown flags forwarded to Genie Code. Separate wrapper options with --",
      )
      .allowUnknownOption()
      .passThroughOptions()
      .allowExcessArguments()
      .showHelpAfterError(),
    GenieCodeOptionsSchema,
  );
  program.action(async (genieArgs: string[]) => {
    await dependencies.run({
      cwd: process.cwd(),
      genieArgs,
      options: parseArgs(program, GenieCodeOptionsSchema),
    });
  });
  return program;
}
