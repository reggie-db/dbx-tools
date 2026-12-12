/**
 * Browser-safe schemas for Databricks authentication configuration values.
 *
 * @module
 */

import { databricksEnvironmentNames, parseList } from "@dbx-tools/shared-core";
import { z } from "zod";

import { AuthType, TargetKind } from "./config.ts";

export const authTypeSchema = z
  .enum(AuthType)
  .meta({ env: databricksEnvironmentNames.authType, flag: false })
  .describe("Databricks authentication type values.");

export const authTypePreferenceSchema = z
  .preprocess((value: AuthType | AuthType[] | undefined) => {
    if (value === undefined) return value;
    const entries = Array.isArray(value) ? value : [value];
    return entries.flatMap((entry) =>
      typeof entry === "string" && entry.trim() ? parseList(entry) : [entry],
    );
  }, z.array(authTypeSchema))
  .default([AuthType.DatabricksCli, AuthType.OAuthM2M, AuthType.PersonalAccessToken])
  .describe(
    "Ordered auth types for ambient same-target profile selection; repeat or separate with commas. An empty list disables preference.",
  )
  .meta({ env: "AUTH_PREFER_AUTH_TYPE" });

/** Single or ordered authentication-type preference accepted by configuration. */
export type AuthTypePreference = z.input<typeof authTypePreferenceSchema>;

export const targetKindSchema = z
  .enum(TargetKind)
  .describe("Databricks authentication target values.");
