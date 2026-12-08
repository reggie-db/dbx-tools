/** Serialized configuration for AppKit presentation storage. */
import { dirname, resolve } from "node:path";
import type { BasePluginConfig } from "@databricks/appkit";
import { configUtils } from "@dbx-tools/core";
import type { PresentationFileSource } from "@dbx-tools/presentation";
import type { JSONSchema7 } from "json-schema";
import { z } from "zod";

export const PresentationPluginOptionsSchema = z
  .object({
    storageRoot: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "Central dbx-slides storage root; dbx-slides provisions hashed per-user homes beneath it.",
      ),
    nativeServerUrl: z
      .string()
      .trim()
      .url()
      .optional()
      .describe(
        "Loopback URL of an already-running dbx-slides editor server; bypasses managed installation and process ownership.",
      ),
  })
  .strict()
  .describe("AppKit presentation storage options.");

export type PresentationPluginOptions = z.input<typeof PresentationPluginOptionsSchema>;

/** AppKit base configuration plus serialized presentation options. */
export type PresentationSerializedPluginConfig = BasePluginConfig & PresentationPluginOptions;

/** Fully resolved presentation storage. */
export interface ResolvedPresentationPluginOptions {
  readonly storageRoot: string;
  readonly nativeServerUrl?: URL;
}

/** JSON Schema published through the AppKit presentation plugin manifest. */
export const PRESENTATION_CONFIG_SCHEMA = z.toJSONSchema(PresentationPluginOptionsSchema, {
  target: "draft-7",
  io: "input",
}) as JSONSchema7;

/** Resolve explicit configuration before shared DBX_TOOLS_* configuration sources. */
export function resolvePresentationPluginOptions(
  config: PresentationPluginOptions,
  source: PresentationFileSource,
): ResolvedPresentationPluginOptions {
  const parsed = PresentationPluginOptionsSchema.parse({
    storageRoot:
      config.storageRoot ?? configUtils.text("PRESENTATION_STORAGE_ROOT", { cwd: source.cwd }),
    nativeServerUrl:
      config.nativeServerUrl ??
      configUtils.text("PRESENTATION_NATIVE_SERVER_URL", { cwd: source.cwd }),
  });
  const nativeServerUrl = parsed.nativeServerUrl
    ? validateNativeServerUrl(new URL(parsed.nativeServerUrl))
    : undefined;
  return {
    storageRoot: resolve(source.cwd, parsed.storageRoot ?? dirname(source.deckDirectory)),
    ...(nativeServerUrl ? { nativeServerUrl } : {}),
  };
}

function validateNativeServerUrl(url: URL): URL {
  if (url.protocol !== "http:") {
    throw new Error("Presentation native server URL must use HTTP loopback.");
  }
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) {
    throw new Error("Presentation native server URL must use a loopback host.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("Presentation native server URL cannot include credentials, query, or hash.");
  }
  if (!url.pathname.endsWith("/")) {
    throw new Error("Presentation native server URL must end with a slash.");
  }
  return url;
}
