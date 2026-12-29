/**
 * Foreground `dbx auth-proxy` command.
 *
 * Options come from one Zod schema, so flags, environment variables, `.env`
 * values, generated help, and service arguments stay in agreement.
 * `@dbx-tools/auth-fetch/server` reads the `--config` file and runs the proxy.
 *
 * @module
 */

import { resolve } from "node:path";
import { type AuthProxyCliOptions, AuthProxyCliOptionsSchema } from "@dbx-tools/auth-fetch";
import {
  type AuthProxyOptionsDependencies,
  type AuthProxyRunOptions,
  resolveAuthProxyOptions,
  runAuthProxy,
} from "@dbx-tools/auth-fetch/server";
import { addArgs, explicitArgs, parseArgs, serializeArgs } from "@dbx-tools/cli-args";
import {
  buildServiceCommand,
  type CliServiceCliDependencies,
  type CliServiceDefinition,
  type CliServiceInstallOptions,
} from "@dbx-tools/cli-service";
import { defineDatabricksService } from "@dbx-tools/cli-service/databricks";
import { listenClientUrl } from "@dbx-tools/shared-core";
import { Command } from "commander";

import { PACKAGE_VERSION } from "../../index.ts";

/** Injectable boundaries for CLI tests and embedding. */
export interface AuthProxyCliDependencies extends AuthProxyOptionsDependencies {
  /** Start the proxy and resolve when it stops. */
  start: typeof runAuthProxy;
  /** Service CLI boundary. */
  readonly service?: CliServiceCliDependencies;
}

const DEFAULT_DEPENDENCIES: AuthProxyCliDependencies = {
  start: runAuthProxy,
};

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
          authProxyServiceDefinition(
            explicitArgs(program, parseArgs(program, AuthProxyCliOptionsSchema), [
              "cli",
              "env",
            ]) as Partial<AuthProxyCliOptions>,
            serviceOptions,
          ),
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
  return defineDatabricksService(import.meta.url, "auth-proxy", serviceOptions, resolved.profile, {
    command: {
      arguments: serializeArgs(persisted),
    },
    menu: [{ type: "url", label: "Auth proxy", url: listenClientUrl(resolved.listen) }],
  });
}

/** Parsed options layered over the config file by flags and exact environment names. */
async function authProxyOptions(
  command: Command,
  dependencies: AuthProxyCliDependencies,
): Promise<AuthProxyRunOptions> {
  const parsed: AuthProxyCliOptions = parseArgs(command, AuthProxyCliOptionsSchema);
  const explicit = explicitArgs(command, parsed, ["cli", "env"]) as Partial<AuthProxyCliOptions>;
  return resolveAuthProxyOptions(parsed, explicit, dependencies);
}
