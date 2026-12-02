/**
 * Commander-owned Graphiti CLI and shared current-user service definition.
 *
 * This module owns every user-facing Graphiti command. The shared Graphiti Zod
 * schema owns its options, environment names, defaults, and validation. The
 * Node Graphiti package owns runtime and Python interaction.
 *
 * @module
 */
import { homedir } from "node:os";
import { join } from "node:path";

import { runtime as graphitiRuntime } from "@dbx-tools/appkit-memory/graphiti";
import { addArgs, parseArgs, serializeArgs } from "@dbx-tools/cli-args";
import {
  buildConfiguredServiceCommand,
  type CliServiceCliDependencies,
  defineService,
  type CliServiceDefinition,
  type CliServiceInstallOptions,
} from "@dbx-tools/cli-service";
import { serviceTrayIcon } from "@dbx-tools/cli-service";
import {
  GraphitiCliOptionsSchema,
  GraphitiOptionsSchema,
  type GraphitiOptions,
} from "@dbx-tools/shared-graphiti";
import { Command } from "commander";

import { PACKAGE_VERSION } from "../../index.ts";
import { databricksServiceAuthCommand } from "../service-auth.ts";

const DEFAULT_SERVICE_DIRECTORY = join(homedir(), ".dbx-tools", "services", "graphiti");
const DEFAULT_SERVICE_HOME = join(homedir(), ".dbx-tools", "graphiti");
type GraphitiRuntimeOptions = graphitiRuntime.GraphitiRuntimeOptions;

/** Injectable runtime and service lifecycle boundaries for CLI callers. */
export interface GraphitiCliDependencies {
  /** Run the Graphiti stack through the Node runtime owner. */
  run(options: GraphitiRuntimeOptions): Promise<void>;
  /** Shared service command dependencies for tests and embedding. */
  readonly service?: CliServiceCliDependencies;
}

/** Runtime options persisted when installing the Graphiti desktop service. */
export type GraphitiServiceOptions = GraphitiOptions;

/** Define a Graphiti service without duplicating installation or lifecycle policy. */
export function graphitiServiceDefinition(
  options: GraphitiServiceOptions = {},
  serviceOptions: Pick<CliServiceInstallOptions, "waitForAuth"> = {},
): CliServiceDefinition {
  const resolved = GraphitiOptionsSchema.parse({
    ...options,
    graphitiHome: options.graphitiHome ?? DEFAULT_SERVICE_HOME,
  });
  const waitForAuth = serviceOptions.waitForAuth ?? "auto";
  return defineService(import.meta.url, {
    id: "dbx-tools.cli-graphiti",
    name: "dbx graphiti",
    icon: serviceTrayIcon("graphiti"),
    dataDirectory: DEFAULT_SERVICE_DIRECTORY,
    waitForAuth,
    authCommand: databricksServiceAuthCommand(waitForAuth, resolved.profile),
    pythonPackage: {
      name: resolved.databaseUrl ? "dbx-tools-graphiti" : "dbx-tools-graphiti[dev]",
    },
    command: {
      binName: "dbx-graphiti",
      arguments: serializeArgs(resolved),
    },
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
      GraphitiCliOptionsSchema,
      (options, serviceOptions) => graphitiServiceDefinition(options, serviceOptions),
      dependencies.service,
    ),
  );
  return program;
}

function parseGraphitiOptions(command: Command): GraphitiOptions {
  return GraphitiOptionsSchema.parse(parseArgs(command, GraphitiCliOptionsSchema));
}
