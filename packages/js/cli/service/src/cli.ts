/**
 * Commander command group for the shared system-tray service lifecycle.
 *
 * Consuming CLIs should mount {@link buildServiceCommand} instead of defining
 * package-local install/start/stop/status commands with divergent behavior.
 *
 * @module
 */

import { addArgs, parseArgs, type CliObjectSchema } from "@dbx-tools/cli-args";
import { spawn } from "@dbx-tools/core";
import { Command } from "commander";

import { defaultRuntimeContext, resolveServicePaths } from "./_paths.ts";
import type { CliServiceDefinition } from "./definition.ts";
import {
  CliServiceInstallOptionsSchema,
  CliServiceReinstallOptionsSchema,
  type CliServiceInstallOptions,
} from "./installation.ts";
import { CliService, type CliServiceLifecycle } from "./service.ts";

/** Service identity plus an install-only factory for consuming CLI configuration. */
export interface CliServiceConfiguredDefinition {
  /** Stable definition used to locate service state without parsing runtime options. */
  readonly definition: CliServiceDefinition;
  /** Resolve consuming options only when a fresh installation is requested. */
  readonly configure: (options?: CliServiceInstallOptions) => CliServiceDefinition;
}

/** Static definition or configured definition used by a service command group. */
export type CliServiceDefinitionSource = CliServiceDefinition | CliServiceConfiguredDefinition;

/** Injectable lifecycle and output boundary for service CLI tests and composition. */
export interface CliServiceCliDependencies {
  /** Construct the lifecycle manager used by command actions. */
  create(definition: CliServiceDefinition): CliServiceLifecycle;
  /** Write the JSON result of the status command. */
  write(value: string): void;
  /** Run a caller-supplied command with inherited terminal input and output. */
  readonly execute?: (command: string, arguments_: readonly string[]) => Promise<void>;
}

const DEFAULT_DEPENDENCIES = {
  create: (definition) => new CliService(definition),
  write: (value) => process.stdout.write(value),
  execute: async (command: string, arguments_: readonly string[]) => {
    await spawn(command, arguments_, { check: true });
  },
} satisfies CliServiceCliDependencies;

/** Build installation, reinstallation, and lifecycle commands for a service. */
export function buildServiceCommand(
  source: CliServiceDefinitionSource,
  dependencies: CliServiceCliDependencies = DEFAULT_DEPENDENCIES,
): Command {
  const definition = "configure" in source ? source.definition : source;
  const service = () => dependencies.create(definition);
  const execute = dependencies.execute ?? DEFAULT_DEPENDENCIES.execute;
  const command = new Command("service")
    .enablePositionalOptions()
    .description(`Install and manage the ${definition.name} desktop service`);

  const install = addArgs(
    command.command("install").description("Install the service for the current user and start it"),
    CliServiceInstallOptionsSchema,
  );
  install.action(async () => {
    const options = parseArgs(install, CliServiceInstallOptionsSchema);
    const configured = "configure" in source ? source.configure(options) : source;
    const runtime = defaultRuntimeContext();
    if (
      configured.id !== definition.id ||
      configured.packageName !== definition.packageName ||
      resolveServicePaths(configured, runtime).directory !==
        resolveServicePaths(definition, runtime).directory
    ) {
      throw new Error(
        "Configured service identity and data directory must match its stable definition",
      );
    }
    await dependencies.create(configured).install(options);
  });

  const reinstall = addArgs(
    command
      .command("reinstall")
      .description("Rebuild the service with the current package and saved installation settings"),
    CliServiceReinstallOptionsSchema,
  );
  reinstall.action(async () => {
    for (let parent = command.parent; parent; parent = parent.parent) {
      const owner = parent;
      const supplied = parent.options.find(
        (option) => owner.getOptionValueSource(option.attributeName()) === "cli",
      );
      if (supplied) {
        throw new Error(
          `service reinstall preserves saved runtime settings; use service install to change ${supplied.long ?? supplied.flags}`,
        );
      }
    }
    const overrides = Object.fromEntries(
      reinstall.options
        .map((option) => option.attributeName())
        .filter((key) => reinstall.getOptionValueSource(key) === "cli")
        .map((key) => [key, reinstall.getOptionValue(key)]),
    );
    await service().reinstall(CliServiceReinstallOptionsSchema.parse(overrides));
  });

  command
    .command("start")
    .description("Start the installed service")
    .action(async () => {
      await service().start();
    });

  command
    .command("stop")
    .description("Stop the running service")
    .action(async () => {
      await service().stop();
    });

  command
    .command("restart")
    .description("Restart the installed service")
    .action(async () => {
      await service().restart();
    });

  command
    .command("status")
    .description("Print service installation and process state as JSON")
    .action(async () => {
      dependencies.write(`${JSON.stringify(await service().status(), null, 2)}\n`);
    });

  command
    .command("logs")
    .description("Print the service log path or append it to a command")
    .argument("[command...]", "Command and arguments to run before the service log path")
    .allowUnknownOption()
    .passThroughOptions()
    .allowExcessArguments()
    .action(async (commandArguments: string[]) => {
      const logPath = service().logPath();
      if (commandArguments.length === 0) {
        dependencies.write(`${logPath}\n`);
        return;
      }
      const [executable, ...arguments_] = commandArguments;
      await execute(executable!, [...arguments_, logPath]);
    });

  command
    .command("uninstall")
    .description("Stop and remove the service for the current user")
    .action(async () => {
      await service().uninstall();
    });

  return command;
}

/** Bind an owning install-option schema while keeping lifecycle lookup independent of it. */
export function buildConfiguredServiceCommand<TSchema extends CliObjectSchema>(
  definition: CliServiceDefinition,
  schema: TSchema,
  source: (
    options: ReturnType<TSchema["parse"]>,
    serviceOptions?: CliServiceInstallOptions,
  ) => CliServiceDefinition,
  dependencies: CliServiceCliDependencies = DEFAULT_DEPENDENCIES,
): Command {
  let install!: Command;
  const command = buildServiceCommand(
    {
      definition,
      configure: (serviceOptions) => source(parseArgs(install, schema), serviceOptions),
    },
    dependencies,
  );
  install = command.commands.find((child) => child.name() === "install")!;
  addArgs(install, schema);
  return command;
}
