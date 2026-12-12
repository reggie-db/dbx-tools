/**
 * Databricks auth command-line option schemas and runtime projection.
 *
 * @module
 */

import {
  AuthOptionsSchema,
  DatabricksAuthOptionsSchema,
  type DatabricksAuthOptions,
} from "@dbx-tools/auth";
import { parseList } from "@dbx-tools/shared-core";
import { z } from "zod";

export const AuthCliOptionsSchema = z
  .object({
    profile: DatabricksAuthOptionsSchema.shape.profile,
    configFile: DatabricksAuthOptionsSchema.shape.configFile,
    scopes: z
      .preprocess(
        (value) =>
          Array.isArray(value) ? value.flatMap((entry) => parseList(String(entry))) : value,
        z.array(z.string().trim().min(1)),
      )
      .default([])
      .describe("OAuth scopes."),
    target: DatabricksAuthOptionsSchema.shape.target,
    lockTimeoutMs: AuthOptionsSchema.shape.lockTimeoutMs,
    loginTimeoutMs: AuthOptionsSchema.shape.loginTimeoutMs,
    refreshBufferMs: AuthOptionsSchema.shape.refreshBufferMs,
    preferAuthType: DatabricksAuthOptionsSchema.shape.preferAuthType,
    preferUserToMachine: DatabricksAuthOptionsSchema.shape.preferUserToMachine,
  })
  .strict()
  .describe("Options shared by every Databricks auth command.");

export const TokenCommandOptionsSchema = z
  .object({
    forceRefresh: z.boolean().default(false).describe("Refresh the token before returning it."),
    login: z.boolean().default(true).describe("Log in when credentials are missing or invalid."),
    format: z
      .enum(["json", "text"])
      .default("json")
      .describe("Output structured token metadata or only the access token."),
  })
  .strict()
  .describe("Options for returning a Databricks access token.");

export type AuthCliOptions = z.output<typeof AuthCliOptionsSchema>;

export type TokenCommandOptions = z.output<typeof TokenCommandOptionsSchema>;

/** Project CLI controls without overriding the auth package's credential-source resolution. */
export function databricksAuthOptions(options: AuthCliOptions): DatabricksAuthOptions {
  return {
    profile: options.profile,
    configFile: options.configFile,
    scopes: options.scopes.length > 0 ? options.scopes : undefined,
    target: options.target,
    auth: {
      lockTimeoutMs: options.lockTimeoutMs,
      loginTimeoutMs: options.loginTimeoutMs,
      refreshBufferMs: options.refreshBufferMs,
    },
    preferUserToMachine: options.preferUserToMachine,
    preferAuthType: options.preferAuthType,
  };
}
