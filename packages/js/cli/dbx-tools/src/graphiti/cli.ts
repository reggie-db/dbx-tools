/**
 * Commander-owned Graphiti CLI and shared current-user service definition.
 *
 * This module owns every user-facing Graphiti command. The shared Graphiti Zod
 * schema owns its options, environment names, defaults, and validation. The
 * Node Graphiti package owns runtime and Python interaction.
 *
 * @module
 */
import { runtime as graphitiRuntime } from "@dbx-tools/appkit-memory/graphiti";
import { addArgs, parseArgs } from "@dbx-tools/cli-args";
import {
  buildConfiguredServiceCommand,
  type CliServiceCliDependencies,
  type CliServiceDefinition,
  type CliServiceInstallOptions,
} from "@dbx-tools/cli-service";
import { serviceTrayIcon } from "@dbx-tools/cli-service";
import { defineDatabricksService } from "@dbx-tools/cli-service/databricks";
import { GraphitiCliOptionsSchema, type GraphitiOptions } from "@dbx-tools/shared-graphiti";
import { Command } from "commander";

import { PACKAGE_VERSION } from "../../index.ts";

/** Injectable runtime and service lifecycle boundaries for CLI callers. */
export interface GraphitiCliDependencies {
  /** Run the Graphiti stack through the Node runtime owner. */
  run: typeof graphitiRuntime.runGraphiti;
  /** Shared service command dependencies for tests and embedding. */
  readonly service?: CliServiceCliDependencies;
}

/** Define a Graphiti service without duplicating installation or lifecycle policy. */
export function graphitiServiceDefinition(
  options: GraphitiOptions = {},
  serviceOptions: Pick<CliServiceInstallOptions, "waitForAuth"> = {},
): CliServiceDefinition {
  const { profile, ...runtime } = graphitiRuntime.graphitiServiceRuntime(options);
  return defineDatabricksService(import.meta.url, "graphiti", serviceOptions, profile, {
    icon: serviceTrayIcon("graphiti"),
    ...runtime,
  });
}

/** Build foreground execution and shared desktop-service commands. */
export function buildProgram(
  name = "dbx graphiti",
  dependencies: GraphitiCliDependencies = { run: graphitiRuntime.runGraphiti },
): Command {
  const program = addArgs(
    new Command()
      .name(name)
      .description("Run Graphiti or manage its current-user desktop service")
      .version(PACKAGE_VERSION, "-v, --version")
      .enablePositionalOptions(),
    GraphitiCliOptionsSchema,
  ).action(async () => {
    await dependencies.run(parseGraphitiOptions(program));
  });

  program.addCommand(
    buildConfiguredServiceCommand(
      graphitiServiceDefinition(),
      GraphitiCliOptionsSchema,
      (options, serviceOptions) => graphitiServiceDefinition(options, serviceOptions),
      dependencies.service,
    ),
  );
  return program;
}

function parseGraphitiOptions(command: Command): GraphitiOptions {
  return parseArgs(command, GraphitiCliOptionsSchema);
}
