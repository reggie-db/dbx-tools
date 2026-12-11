/**
 * Serialized options for Bun development package linking.
 *
 * @module
 */

import { z } from "zod";
import { DevCommandOptionsSchema } from "../command-options.ts";
import { PackageDiscoveryOptionsSchema } from "../packages/options.ts";

/** Exact environment key carrying CLI-resolved preload options as JSON. */
export const DEV_LINK_OPTIONS_ENV = "DBX_TOOLS_DEV_LINK_OPTIONS";

/** Package discovery plus Bun development-link controls. */
export const DevLinkOptionsSchema = PackageDiscoveryOptionsSchema.extend({
  consumerPackages: z
    .array(z.string().min(1))
    .default([])
    .describe("Package names whose exact exports must resolve from the consuming application")
    .meta({ env: "DEV_LINK_CONSUMER_PACKAGE", merge: "union" }),
  duplicatePolicy: z
    .enum(["warn", "error"])
    .default("warn")
    .describe("How to handle duplicate local package names")
    .meta({ env: "DEV_LINK_DUPLICATE_POLICY" }),
}).describe("Discover local packages and register exact Bun development mappings");

/**
 * Options serialized to the Bun preload. The activation field is composed from
 * the unified command schema so the CLI and preload share one owner.
 */
export const DevLinkPreloadOptionsSchema = DevLinkOptionsSchema.extend({
  link: DevCommandOptionsSchema.shape.link,
}).describe("Development-link activation and exact package mapping settings");

/** Explicit Bun development-link options accepted before configuration resolution. */
export type DevLinkOptionsInput = z.input<typeof DevLinkOptionsSchema>;
/** Fully resolved Bun development-link options. */
export type DevLinkOptions = z.output<typeof DevLinkOptionsSchema>;
/** Serialized Bun preload options before defaults and configuration resolution. */
export type DevLinkPreloadOptionsInput = z.input<typeof DevLinkPreloadOptionsSchema>;
/** Fully resolved Bun preload options. */
export type DevLinkPreloadOptions = z.output<typeof DevLinkPreloadOptionsSchema>;
