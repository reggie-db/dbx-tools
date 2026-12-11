/** Databricks authentication preflight used by installed CLI services. */

import { fileURLToPath } from "node:url";

import { resolveProfile, type DatabricksAuthOptions } from "@dbx-tools/auth";
import { parseArgv } from "@dbx-tools/cli-args";
import { createWorkspaceClient, waitForWorkspaceAuth } from "@dbx-tools/databricks";
import { DatabricksOptionsSchema } from "@dbx-tools/shared-core";
import { z } from "zod";

import {
  CliServiceWaitForAuthSchema,
  type CliServiceCommand,
  type CliServiceDefinitionOptions,
  type CliServiceWaitForAuth,
  WAIT_FOR_AUTH_DEFAULT,
} from "../definition.ts";
import type { CliServiceInstallOptions } from "../installation.ts";

/** Resolve the source or compiled authentication executable beside this package. */
export function resolveServiceAuthEntrypoint(moduleUrl: string): string {
  const extension = moduleUrl.endsWith(".ts") ? "ts" : "js";
  return fileURLToPath(new URL(`../../bin/dbx-service-auth.${extension}`, moduleUrl));
}

const SERVICE_AUTH_ENTRYPOINT = resolveServiceAuthEntrypoint(import.meta.url);

/** Serialized options accepted by the installed service authentication preflight. */
export const DatabricksServiceAuthOptionsSchema = z
  .object({
    waitForAuth: CliServiceWaitForAuthSchema.default(WAIT_FOR_AUTH_DEFAULT),
    profile: z
      .preprocess(
        (value: string | readonly string[] | undefined) =>
          typeof value === "string" ? [value] : value,
        z.array(DatabricksOptionsSchema.shape.profile.unwrap()).min(1).optional(),
      )
      .meta(DatabricksOptionsSchema.shape.profile.meta() ?? {})
      .describe("Databricks profiles requiring authentication preflight."),
  })
  .strict()
  .describe("Databricks authentication preflight options for an installed CLI service.");

/** Options accepted by the installed service authentication preflight. */
export type DatabricksServiceAuthOptions = z.input<typeof DatabricksServiceAuthOptionsSchema>;

/** Injectable authentication and workspace boundaries for the service preflight. */
export interface DatabricksServiceAuthDependencies {
  readonly resolveProfile: typeof resolveProfile;
  readonly createWorkspaceClient: typeof createWorkspaceClient;
  readonly waitForWorkspaceAuth: typeof waitForWorkspaceAuth;
}

const DEFAULT_DEPENDENCIES: DatabricksServiceAuthDependencies = {
  resolveProfile,
  createWorkspaceClient,
  waitForWorkspaceAuth,
};

/** Readiness mode and preflight command for a service definition. */
export function databricksServiceAuth(
  serviceOptions: Pick<CliServiceInstallOptions, "waitForAuth">,
  profile?: DatabricksServiceAuthOptions["profile"],
): Pick<CliServiceDefinitionOptions, "waitForAuth" | "authCommand"> {
  const waitForAuth = serviceOptions.waitForAuth ?? WAIT_FOR_AUTH_DEFAULT;
  return { waitForAuth, authCommand: databricksServiceAuthCommand(waitForAuth, profile) };
}

/** Build the optional preflight compiled beside an installed service command. */
export function databricksServiceAuthCommand(
  waitForAuth: CliServiceWaitForAuth,
  profile?: DatabricksServiceAuthOptions["profile"],
): CliServiceCommand | undefined {
  if (waitForAuth === "false") return undefined;
  const profiles = DatabricksServiceAuthOptionsSchema.shape.profile.parse(profile) ?? [];
  return {
    entrypoint: SERVICE_AUTH_ENTRYPOINT,
    arguments: ["--wait-for-auth", waitForAuth, ...profiles.flatMap((name) => ["--profile", name])],
  };
}

/** Wait for `currentUser.me()` when the selected service mode requires it. */
export async function runDatabricksServiceAuth(
  options: DatabricksServiceAuthOptions,
  dependencies: DatabricksServiceAuthDependencies = DEFAULT_DEPENDENCIES,
): Promise<boolean> {
  const { waitForAuth, profile } = DatabricksServiceAuthOptionsSchema.parse(options);
  if (waitForAuth === "false") return false;
  let profiles = profile;
  if (waitForAuth === "auto") {
    if (!profiles) {
      const configured = dependencies.resolveProfile();
      if (!configured) return false;
      profiles = [configured.name];
    }
  }
  for (const profile of profiles ?? [undefined]) {
    const authOptions: DatabricksAuthOptions = profile ? { profile } : {};
    const client = await dependencies.createWorkspaceClient(authOptions);
    await dependencies.waitForWorkspaceAuth(client);
  }
  return true;
}

/** Parse and run the installed service authentication preflight. */
export async function runDatabricksServiceAuthCli(argv: readonly string[]): Promise<void> {
  await runDatabricksServiceAuth(parseArgv(DatabricksServiceAuthOptionsSchema, argv));
}
