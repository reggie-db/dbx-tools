/**
 * Foreground `dbx model-gateway` command.
 *
 * @module
 */

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createBearerToken, loadOrCreateBearerTokenFile } from "@dbx-tools/auth-fetch";
import { addArgs, parseArgs, serializeArgs } from "@dbx-tools/cli-args";
import {
  buildServiceCommand,
  type CliServiceCliDependencies,
  defineService,
  type CliServiceDefinition,
  type CliServiceInstallOptions,
} from "@dbx-tools/cli-service";
import {
  MODEL_GATEWAY_ROUTES,
  ModelGatewayCliOptionsSchema,
  resolveModelGatewayCliOptions,
  type ModelGatewayCliOptions,
  type ModelGatewayOptions,
} from "@dbx-tools/shared-model-gateway";
import { Command } from "commander";

import { selectSmartRouterModel, startModelGateway } from "./server.ts";
import { PACKAGE_VERSION } from "../../index.ts";
import { databricksServiceAuthCommand } from "../service-auth.ts";

/** Injectable foreground gateway boundary for CLI tests. */
export interface ModelGatewayCliDependencies {
  start: typeof startModelGateway;
  select?: typeof selectSmartRouterModel;
  /** Optional bearer-token generator for tests and embedding. */
  createToken?(): string;
  /** Optional bearer-token output boundary for tests and embedding. */
  writeToken?(token: string): void;
  /** Optional service CLI boundary for tests and embedding. */
  readonly service?: CliServiceCliDependencies;
}

type ModelGatewayServiceOptions = ModelGatewayOptions & {
  readonly bearerTokenFile?: string;
};

const DEFAULT_DEPENDENCIES: ModelGatewayCliDependencies = {
  start: startModelGateway,
  select: selectSmartRouterModel,
  createToken: createBearerToken,
  writeToken: (token) => process.stdout.write(`${token}\n`),
};

/** Build the tray-only model-gateway service definition. */
export function modelGatewayServiceDefinition(
  options: ModelGatewayServiceOptions = {},
  serviceOptions: Pick<CliServiceInstallOptions, "waitForAuth"> = {},
): CliServiceDefinition {
  const {
    runtimeInfo: _,
    bearerToken: _bearerToken,
    selectModelFrom: _selectModelFrom,
    bearerTokenFile,
    ...resolved
  } = resolveModelGatewayCliOptions(options);
  const persisted = {
    ...resolved,
    ...(bearerTokenFile ? { bearerTokenFile: resolve(bearerTokenFile) } : {}),
  };
  const host = urlHost(clientHost(resolved.listen.host));
  const waitForAuth = serviceOptions.waitForAuth ?? "auto";
  return defineService(import.meta.url, {
    id: "dbx-tools.cli-model-gateway",
    name: "dbx model gateway",
    waitForAuth,
    authCommand: databricksServiceAuthCommand(waitForAuth, resolved.profile),
    command: {
      binName: "dbx-model-gateway",
      arguments: serializeArgs(persisted),
    },
    menu: [
      {
        type: "url",
        label: "Models",
        url: `http://${host}:${resolved.listen.port}${MODEL_GATEWAY_ROUTES.models}`,
      },
    ],
  });
}

/** Build foreground and service model-gateway commands without starting a server. */
export function buildProgram(
  name = "dbx model-gateway",
  dependencies: ModelGatewayCliDependencies = DEFAULT_DEPENDENCIES,
): Command {
  const version = PACKAGE_VERSION;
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
    const { runtimeInfo: _, selectModelFrom, ...serverOptions } = options;
    if (selectModelFrom) {
      const input = await readSelectionInput(selectModelFrom);
      const { bearerTokenFile: _bearerTokenFile, ...selectionOptions } = serverOptions;
      const selected = await (dependencies.select ?? selectSmartRouterModel)(
        selectionOptions,
        input,
      );
      process.stdout.write(`${JSON.stringify(selected, null, 2)}\n`);
      return;
    }
    await dependencies.start(await resolveServerOptions(serverOptions));
  });
  program
    .command("token")
    .description("Generate or print the configured model-gateway bearer token")
    .action(async () => {
      const options = modelGatewayOptions(program);
      const token = options.bearerToken
        ? options.bearerToken
        : options.bearerTokenFile
          ? await loadOrCreateBearerTokenFile(options.bearerTokenFile)
          : (dependencies.createToken ?? createBearerToken)();
      (dependencies.writeToken ?? DEFAULT_DEPENDENCIES.writeToken!)(token);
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

function urlHost(host: string): string {
  return host.includes(":") ? `[${host}]` : host;
}

function clientHost(host: string): string {
  if (host === "0.0.0.0") return "127.0.0.1";
  if (host === "::") return "::1";
  return host;
}

async function resolveServerOptions(
  options: Omit<ModelGatewayCliOptions, "runtimeInfo" | "selectModelFrom">,
): Promise<ModelGatewayOptions> {
  const { bearerTokenFile, ...serverOptions } = options;
  if (!bearerTokenFile) return serverOptions;
  return {
    ...serverOptions,
    bearerToken: await loadOrCreateBearerTokenFile(bearerTokenFile),
  };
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
