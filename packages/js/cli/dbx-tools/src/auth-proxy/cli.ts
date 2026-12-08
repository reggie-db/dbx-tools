/**
 * Foreground `dbx auth-proxy` command.
 *
 * Options come from one Zod schema, so flags, environment variables, `.env`
 * values, generated help, and service arguments stay in agreement. A JSON
 * `--config` file supplies routes and host overrides; flags and environment
 * variables override it.
 *
 * @module
 */

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import {
  type AuthProxyCliOptions,
  AuthProxyCliOptionsSchema,
  type DatabricksFetchOptions,
  DatabricksFetchOptionsSchema,
  createDatabricksFetchRuntime,
  decideTarget,
  resolveDatabricksFetchOptions,
  verifyUpstreams,
  type VerificationResult,
} from "@dbx-tools/auth-fetch";
import { startAuthProxyServer } from "@dbx-tools/auth-fetch/server";
import { addArgs, parseArgs, serializeArgs } from "@dbx-tools/cli-args";
import {
  buildServiceCommand,
  type CliServiceCliDependencies,
  type CliServiceDefinition,
  type CliServiceInstallOptions,
  defineService,
} from "@dbx-tools/cli-service";
import { formatListenAddress } from "@dbx-tools/shared-core";
import { Command } from "commander";

import { PACKAGE_VERSION } from "../../index.ts";
import { loadOrCreateBearerTokenFile } from "../model-gateway/token.ts";
import { databricksServiceAuthCommand } from "../service-auth.ts";

/** Injectable boundaries for CLI tests and embedding. */
export interface AuthProxyCliDependencies {
  /** Start the proxy and resolve when it stops. */
  start: typeof runAuthProxy;
  /** Read the `--config` file. */
  readConfig?(path: string): Promise<string>;
  /** Service CLI boundary. */
  readonly service?: CliServiceCliDependencies;
}

const DEFAULT_DEPENDENCIES: AuthProxyCliDependencies = {
  start: runAuthProxy,
  readConfig: (path) => readFile(path, "utf8"),
};

/** CLI-only fields that never reach the runtime options. */
const CLI_ONLY = new Set(["config", "bearerTokenFile"]);

/** Build the foreground and service auth-proxy commands without starting a server. */
export function buildProgram(
  name = "dbx auth-proxy",
  dependencies: AuthProxyCliDependencies = DEFAULT_DEPENDENCIES,
): Command {
  const program = addArgs(
    new Command()
      .name(name)
      .description("Run a local proxy that adds Databricks credentials to upstream requests")
      .version(PACKAGE_VERSION, "-v, --version"),
    AuthProxyCliOptionsSchema,
  ).action(async () => {
    await dependencies.start(await authProxyOptions(program, dependencies));
  });
  program.addCommand(
    buildServiceCommand(
      {
        definition: authProxyServiceDefinition(),
        configure: (serviceOptions) =>
          authProxyServiceDefinition(explicitOptions(program), serviceOptions),
      },
      dependencies.service,
    ),
  );
  return program;
}

/**
 * Build the current-user service definition for the auth proxy. Only explicit
 * options are persisted; a `--config` file is persisted by absolute path and
 * read when the service starts. Bearer tokens are never serialized.
 */
export function authProxyServiceDefinition(
  options: Partial<AuthProxyCliOptions> = {},
  serviceOptions: Pick<CliServiceInstallOptions, "waitForAuth"> = {},
): CliServiceDefinition {
  const { bearerToken: _bearerToken, bearerTokenFile, config, ...rest } = options;
  const resolved = AuthProxyCliOptionsSchema.parse(rest);
  const persisted = {
    ...rest,
    ...(config ? { config: resolve(config) } : {}),
    ...(bearerTokenFile ? { bearerTokenFile: resolve(bearerTokenFile) } : {}),
  };
  const waitForAuth = serviceOptions.waitForAuth ?? "auto";
  return defineService(import.meta.url, {
    id: "dbx-tools.cli-auth-proxy",
    name: "dbx auth proxy",
    waitForAuth,
    authCommand: databricksServiceAuthCommand(waitForAuth, resolved.profile),
    command: {
      binName: "dbx-auth-proxy",
      arguments: serializeArgs(persisted),
    },
    menu: [{ type: "url", label: "Auth proxy", url: clientUrl(resolved.listen) }],
  });
}

/**
 * Merge the config file with explicit flags and environment variables, then
 * validate. Without a file, the parsed values (including `.env` and schema
 * defaults) are used as is.
 */
async function authProxyOptions(
  command: Command,
  dependencies: AuthProxyCliDependencies,
): Promise<DatabricksFetchOptions & { readonly bearerTokenFile?: string }> {
  const parsed: AuthProxyCliOptions = parseArgs(command, AuthProxyCliOptionsSchema);
  const explicit = explicitOptions(command, parsed);
  const base = parsed.config
    ? await readConfigFile(parsed.config, dependencies)
    : (parsed as Record<string, unknown>);
  const merged = Object.fromEntries(
    Object.entries({ ...base, ...explicit }).filter(([key]) => !CLI_ONLY.has(key)),
  );
  if (parsed.bearerToken) merged.bearerToken = parsed.bearerToken;
  if (parsed.bearerTokenFile) {
    merged.bearerToken = await loadOrCreateBearerTokenFile(parsed.bearerTokenFile);
  }
  const validated = DatabricksFetchOptionsSchema.safeParse(merged);
  if (!validated.success) {
    const issue = validated.error.issues[0];
    throw new Error(
      `Invalid auth-proxy options at ${issue?.path.join(".") || "(root)"}: ${issue?.message}`,
    );
  }
  return {
    ...(merged as DatabricksFetchOptions),
    ...(parsed.bearerTokenFile ? { bearerTokenFile: parsed.bearerTokenFile } : {}),
  };
}

/** Options set by a flag or an environment variable, as opposed to defaults. */
function explicitOptions(
  command: Command,
  parsed: AuthProxyCliOptions = parseArgs(command, AuthProxyCliOptionsSchema),
): Partial<AuthProxyCliOptions> {
  const explicit: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(parsed)) {
    const source = command.getOptionValueSource(key);
    if (source === "cli" || source === "env") explicit[key] = value;
  }
  return explicit as Partial<AuthProxyCliOptions>;
}

async function readConfigFile(
  path: string,
  dependencies: AuthProxyCliDependencies,
): Promise<Record<string, unknown>> {
  const text = await (dependencies.readConfig ?? DEFAULT_DEPENDENCIES.readConfig!)(path);
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`Auth-proxy config ${path} is not valid JSON: ${(error as Error).message}`);
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Auth-proxy config ${path} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}

/** Start the proxy, print its routes, and stay up until SIGINT or SIGTERM. */
export async function runAuthProxy(options: DatabricksFetchOptions): Promise<void> {
  const { bearerTokenFile: _file, ...runtimeOptions } = options as DatabricksFetchOptions & {
    bearerTokenFile?: string;
  };
  const runtime = createDatabricksFetchRuntime(runtimeOptions);
  const verified = runtime.options.verify ? await verifyUpstreams(runtime) : [];
  const server = await startAuthProxyServer(runtime);
  const lines = [`auth-proxy listening on ${server.url}`];
  for (const upstream of staticUpstreams(runtime.options)) {
    const decision = decideTarget(new URL(upstream), runtime.decide);
    const result = verified.find((entry) => entry.upstream === new URL(upstream).origin);
    lines.push(`  ${upstream} -> ${describeRoute(decision, result)}`);
  }
  if (runtime.options.pathHost) {
    lines.push(`  ${server.url}/<databricks-host>/<path> -> https://<databricks-host>/<path>`);
  }
  if (runtime.options.subdomain) {
    lines.push(`  http://<databricks-host>.localhost:${new URL(server.url).port}/<path>`);
  }
  process.stdout.write(`${lines.join("\n")}\n`);
  await new Promise<void>((done) => {
    const stop = () => void server.close().then(done);
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
}

function staticUpstreams(options: ReturnType<typeof resolveDatabricksFetchOptions>): string[] {
  const upstreams = options.upstream ? [options.upstream] : [];
  for (const route of options.routes) if (route.upstream) upstreams.push(route.upstream);
  return [...new Set(upstreams)];
}

function describeRoute(
  decision: ReturnType<typeof decideTarget>,
  result: VerificationResult | undefined,
): string {
  if (decision.action === "reject") return `unresolved: ${decision.reason}`;
  if (!decision.credentialed) return "no credentials";
  const parts = [`profile ${decision.profile}`];
  if (result?.identity) parts.push(`as ${result.identity}`);
  if (result?.appLink) parts.push(`app permissions ${result.appLink}`);
  return parts.join(", ");
}

function clientUrl(listen: AuthProxyCliOptions["listen"]): string {
  if (listen.scheme !== "tcp") return formatListenAddress(listen);
  const host = listen.host === "0.0.0.0" ? "127.0.0.1" : listen.host === "::" ? "::1" : listen.host;
  return `http://${host.includes(":") ? `[${host}]` : host}:${listen.port}`;
}
