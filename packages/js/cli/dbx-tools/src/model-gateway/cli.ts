/**
 * Foreground `dbx model-gateway` command.
 *
 * @module
 */

import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { type BearerTokenSources, resolveBearerToken } from "@dbx-tools/auth-fetch";
import { addArgs, parseArgs, serializeArgs } from "@dbx-tools/cli-args";
import {
  buildServiceCommand,
  type CliServiceCliDependencies,
  defineService,
  type CliServiceDefinition,
  type CliServiceInstallOptions,
} from "@dbx-tools/cli-service";
import { databricksServiceAuth } from "@dbx-tools/cli-service/databricks";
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

import { selectSmartRouterModel, startModelGateway } from "./server.ts";
import { PACKAGE_VERSION } from "../../index.ts";
import { listenClientUrl } from "../_listen-url.ts";

/** Injectable foreground gateway boundary for CLI tests. */
export interface ModelGatewayCliDependencies {
  start: typeof startModelGateway;
  select?: typeof selectSmartRouterModel;
  /** Optional bearer-token resolver for tests and embedding. */
  resolveToken?: typeof resolveBearerToken;
  /** Optional bearer-token output boundary for tests and embedding. */
  writeToken?(token: string): void;
  /** Optional service CLI boundary for tests and embedding. */
  readonly service?: CliServiceCliDependencies;
}

const DEFAULT_BEARER_TOKEN_FILE = join(homedir(), ".dbx-tools", "model-gateway", "token");

type ModelGatewayServiceOptions = z.input<typeof ModelGatewayCliOptionsSchema>;

/** CLI fields that select a command mode or a token source rather than server options. */
const CLI_ONLY_KEYS = Object.keys(ModelGatewayCliOptionsSchema.shape).filter(
  (key) => !(key in ModelGatewayOptionsSchema.shape),
);

/** CLI options without fields the server does not accept. */
function serverOptions(options: ModelGatewayCliOptions): ModelGatewayOptions {
  return Object.fromEntries(
    Object.entries(options).filter(([key]) => !CLI_ONLY_KEYS.includes(key)),
  ) as ModelGatewayOptions;
}

/** Configured token source, or the persistent default token file. */
function tokenSources(options: ModelGatewayCliOptions): BearerTokenSources {
  return options.bearerToken || options.bearerTokenFile
    ? options
    : { bearerTokenFile: DEFAULT_BEARER_TOKEN_FILE };
}

const DEFAULT_DEPENDENCIES: ModelGatewayCliDependencies = {
  start: startModelGateway,
  select: selectSmartRouterModel,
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
  return defineService(import.meta.url, {
    id: "dbx-tools.cli-model-gateway",
    name: "dbx model gateway",
    ...databricksServiceAuth(serviceOptions, resolved.profile),
    command: {
      binName: "dbx-model-gateway",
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
  });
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
      .description("Run or manage the AppKit Databricks model gateway")
      .version(version, "-v, --version"),
    ModelGatewayCliOptionsSchema,
  ).action(async () => {
    const options = modelGatewayOptions(program);
    if (options.runtimeInfo) {
      process.stdout.write(`${JSON.stringify({ implementation: "typescript-appkit", version })}\n`);
      return;
    }
    if (options.selectModelFrom) {
      const input = await readSelectionInput(options.selectModelFrom);
      const selected = await (dependencies.select ?? selectSmartRouterModel)(
        serverOptions(options),
        input,
      );
      process.stdout.write(`${JSON.stringify(selected, null, 2)}\n`);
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

async function readSelectionInput(path: string): Promise<unknown> {
  const text = path === "-" ? await readStandardInput() : await readFile(path, "utf8");
  const trimmed = text.trim();
  if (!trimmed) throw new Error("Smart Router selection input is empty");
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return text;
  }
}

async function readStandardInput(): Promise<string> {
  process.stdin.setEncoding("utf8");
  let text = "";
  for await (const chunk of process.stdin) text += chunk;
  return text;
}
