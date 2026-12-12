/**
 * Options owned by the lazy `dbx code` launcher.
 *
 * @module
 */

import { OpenCodeOptionsSchema } from "@dbx-tools/opencode";
import { z } from "zod";

/** Wrapper options consumed before the remaining arguments are forwarded to OpenCode. */
export const CodeCliOptionsSchema = OpenCodeOptionsSchema.extend({
  profile: OpenCodeOptionsSchema.shape.profile.meta({
    ...(OpenCodeOptionsSchema.shape.profile.meta() ?? {}),
    flag: true,
  }),
  configFile: OpenCodeOptionsSchema.shape.configFile.meta({
    ...(OpenCodeOptionsSchema.shape.configFile.meta() ?? {}),
    flag: true,
  }),
})
  .strict()
  .describe("Lazy dbx code launcher options.");

export type CodeCliOptions = z.input<typeof CodeCliOptionsSchema>;

export type ResolvedCodeCliOptions = z.output<typeof CodeCliOptionsSchema>;
