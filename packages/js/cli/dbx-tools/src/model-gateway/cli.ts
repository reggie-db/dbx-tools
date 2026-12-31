/**
 * Foreground `dbx model-gateway` command.
 *
 * @module
 */

import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { startModelGateway } from "@dbx-tools/model-gateway-http";
import { type BearerTokenSources, resolveBearerToken } from "@dbx-tools/auth-fetch";
import { addArgs, parseArgs, pickArgs, serializeArgs } from "@dbx-tools/cli-args";
import {
  buildServiceCommand,
  type CliServiceCliDependencies,
  type CliServiceDefinition,
  type CliServiceInstallOptions,
} from "@dbx-tools/cli-service";
import { defineDatabricksService } from "@dbx-tools/cli-service/databricks";
import { listenClientUrl } from "@dbx-tools/shared-core";
import {
  MODEL_GATEWAY_ROUTES,
  ModelGatewayCliOptionsSchema,
  ModelGatewayOptionsSchema,
  resolveModelGatewayCliOptions,
  type ModelGatewayCliOptions,
  type ModelGatewayOptions,
} from "@dbx-tools/shared-model-gateway";
import { Command } from "commander";
import { z } from "zod";

import { PACKAGE_VERSION } from "../../index.ts";

/** Injectable foreground gateway boundary for CLI tests. */
export interface ModelGatewayCliDependencies {
  start: typeof startModelGateway;
  /** Optional bearer-token resolver for tests and embedding. */
  resolveToken?: typeof resolveBearerToken;
  /** Optional bearer-token output boundary for tests and embedding. */
  writeToken?(token: string): void;
  /** Optional service CLI boundary for tests and embedding. */
  readonly service?: CliServiceCliDependencies;
}

const DEFAULT_BEARER_TOKEN_FILE = join(homedir(), ".dbx-tools", "model-gateway", "token");

type ModelGatewayServiceOptions = z.input<typeof ModelGatewayCliOptionsSchema>;

/** CLI options without fields the server does not accept. */
function serverOptions(options: ModelGatewayCliOptions): ModelGatewayOptions {
  return pickArgs(options, ModelGatewayOptionsSchema) as ModelGatewayOptions;
}

/** Configured token source, or the persistent default token file. */
function tokenSources(options: ModelGatewayCliOptions): BearerTokenSources {
  return options.bearerToken || options.bearerTokenFile
    ? options
    : { bearerTokenFile: DEFAULT_BEARER_TOKEN_FILE };
}

const DEFAULT_DEPENDENCIES: ModelGatewayCliDependencies = {
  start: startModelGateway,
  resolveToken: resolveBearerToken,
  writeToken: (token) => process.stdout.write(`${token}\n`),
};

/** Build the tray-only model-gateway service definition. */
export function modelGatewayServiceDefinition(
  options: ModelGatewayServiceOptions = {},
  serviceOptions: Pick<CliServiceInstallOptions, "waitForAuth"> = {},
): CliServiceDefinition {
  const resolved = resolveModelGatewayCliOptions(options);
  const { bearerToken: _bearerToken, ...persistedOptions } = serverOptions(resolved);
  const persisted = {
    ...persistedOptions,
    bearerTokenFile: resolve(resolved.bearerTokenFile ?? DEFAULT_BEARER_TOKEN_FILE),
  };
  return defineDatabricksService(
    import.meta.url,
    "model-gateway",
    serviceOptions,
    resolved.profile,
    {
      command: {
        arguments: serializeArgs(persisted),
      },
      // A browser cannot send the bearer token, so the link needs loopback access.
      ...(resolved.allowLoopback
        ? {
            menu: [
              {
                type: "url",
                label: "Models",
                url: `${listenClientUrl(resolved.listen)}${MODEL_GATEWAY_ROUTES.models}`,
              },
            ],
          }
        : {}),
    },
  );
}

/** Build foreground and service model-gateway commands without starting a server. */
export function buildProgram(
  name = "dbx model-gateway",
  dependencies: ModelGatewayCliDependencies = DEFAULT_DEPENDENCIES,
): Command {
  const version = PACKAGE_VERSION;
  const resolveToken = dependencies.resolveToken ?? resolveBearerToken;
  const program = addArgs(
    new Command()
      .name(name)
      .description("Run or manage the Databricks model gateway HTTP proxy")
      .version(version, "-v, --version"),
    ModelGatewayCliOptionsSchema,
  ).action(async () => {
    const options = modelGatewayOptions(program);
    if (options.runtimeInfo) {
      process.stdout.write(`${JSON.stringify({ implementation: "typescript", version })}\n`);
      return;
    }
    const bearerToken = await resolveToken(tokenSources(options));
    await dependencies.start({
      ...serverOptions(options),
      ...(bearerToken ? { bearerToken } : {}),
    });
  });
  program
    .command("token")
    .description("Print the model-gateway bearer token, creating its file when needed")
    .action(async () => {
      const token = await resolveToken(tokenSources(modelGatewayOptions(program)));
      (dependencies.writeToken ?? DEFAULT_DEPENDENCIES.writeToken!)(token!);
    });
  const serviceCommand = buildServiceCommand(
    {
      definition: modelGatewayServiceDefinition(),
      configure: (serviceOptions) =>
        modelGatewayServiceDefinition(modelGatewayOptions(program), serviceOptions),
    },
    dependencies.service,
  );
  program.addCommand(serviceCommand);
  return program;
}

function modelGatewayOptions(command: Command): ModelGatewayCliOptions {
  return parseArgs(command, ModelGatewayCliOptionsSchema);
}
