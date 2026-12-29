/**
 * `dbx auth` Commander program for Databricks OAuth.
 *
 * The command delegates profile resolution and token lifecycle to
 * `@dbx-tools/auth`.
 *
 * @module
 */

import {
  AuthCliOptionsSchema,
  clientInfo,
  databricksAuthOptions,
  TokenCommandOptionsSchema,
  tokenJson,
  createAuthClient,
} from "@dbx-tools/auth";
import { addArgs, parseArgs } from "@dbx-tools/cli-args";
import { Command } from "commander";

interface AuthCliDependencies {
  createAuthClient: typeof createAuthClient;
  writeJson(value: unknown): void;
  writeText(value: string): void;
}

const DEFAULT_DEPENDENCIES: AuthCliDependencies = {
  createAuthClient: createAuthClient,
  writeJson: (value) => {
    process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
  },
  writeText: (value) => {
    process.stdout.write(`${value}\n`);
  },
};

/** Build the `dbx auth` Commander program without parsing arguments. */
export function buildProgram(
  name = "dbx auth",
  overrides: Partial<AuthCliDependencies> = {},
): Command {
  const dependencies = { ...DEFAULT_DEPENDENCIES, ...overrides };
  const program = addArgs(
    new Command()
      .name(name)
      .description("Authenticate to Databricks with user or machine OAuth")
      .showHelpAfterError(),
    AuthCliOptionsSchema,
  );
  const client = () =>
    dependencies.createAuthClient(databricksAuthOptions(parseArgs(program, AuthCliOptionsSchema)));

  program
    .command("login")
    .description("Force browser login and return an access token")
    .action(async () => {
      const auth = await client();
      dependencies.writeJson(tokenJson(await auth.token({ login: true })));
    });

  const tokenCommand = addArgs(
    program.command("token").description("Return a valid access token, logging in when needed"),
    TokenCommandOptionsSchema,
  );
  tokenCommand.action(async () => {
    const tokenOptions = parseArgs(tokenCommand, TokenCommandOptionsSchema);
    const auth = await client();
    const token = await auth.token({
      ...(tokenOptions.login ? {} : { login: false }),
      ...(tokenOptions.forceRefresh ? { refresh: true } : {}),
    });
    if (tokenOptions.format === "text") dependencies.writeText(token.accessToken);
    else dependencies.writeJson(tokenJson(token));
  });

  program
    .command("headers")
    .description("Return current Databricks authentication headers")
    .action(async () => {
      const auth = await client();
      dependencies.writeJson(await auth.headers());
    });

  program
    .command("profile")
    .description("Print the configured or automatically detected profile")
    .action(async () => {
      const auth = await client();
      dependencies.writeText(auth.profile ?? "ambient");
    });

  program
    .command("logout")
    .description("Delete the stored credential for the selected profile")
    .action(async () => {
      const auth = await client();
      await auth.logout();
    });

  program
    .command("status")
    .description("Show the resolved authentication client configuration")
    .action(async () => {
      const auth = await client();
      dependencies.writeJson(clientInfo(auth));
    });

  return program;
}
