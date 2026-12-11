/**
 * Serialized activation options for the unified development command.
 *
 * @module
 */

import { z } from "zod";

/** Enable optional development-command stages around one actual command. */
export const DevCommandOptionsSchema = z
  .object({
    link: z
      .boolean()
      .default(false)
      .describe("Preload exact local package mappings into the backend Bun command")
      .meta({ env: "DEV_LINK", short: false }),
    watch: z
      .boolean()
      .default(false)
      .describe("Restart the command after relevant workspace changes")
      .meta({ env: "DEV_WATCH", short: false }),
  })
  .describe("Development command execution stages");

/** Explicit development-command activation options. */
export type DevCommandOptionsInput = z.input<typeof DevCommandOptionsSchema>;
/** Fully resolved development-command activation options. */
export type DevCommandOptions = z.output<typeof DevCommandOptionsSchema>;
