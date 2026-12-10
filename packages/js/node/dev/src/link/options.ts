/**
 * Serialized options for Bun development package linking.
 *
 * @module
 */

import { z } from "zod";
import { PackageDiscoveryOptionsSchema } from "../packages/options.ts";

/** Exact environment key carrying CLI-resolved preload options as JSON. */
export const DEV_LINK_OPTIONS_ENV = "DBX_TOOLS_DEV_LINK_OPTIONS";

/** Package discovery plus Bun development-link controls. */
export const DevLinkOptionsSchema = PackageDiscoveryOptionsSchema.extend({
  devLink: z
    .boolean()
    .default(true)
    .describe("Enable local package mappings in development mode")
    .meta({ env: "DEV_LINK" }),
  duplicatePolicy: z
    .enum(["warn", "error"])
    .default("warn")
    .describe("How to handle duplicate local package names")
    .meta({ env: "DEV_LINK_DUPLICATE_POLICY" }),
}).describe("Discover local packages and register exact Bun development mappings");

/** Explicit Bun development-link options accepted before configuration resolution. */
export type DevLinkOptionsInput = z.input<typeof DevLinkOptionsSchema>;
/** Fully resolved Bun development-link options. */
export type DevLinkOptions = z.output<typeof DevLinkOptionsSchema>;
