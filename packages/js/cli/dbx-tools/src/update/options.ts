/** Options for upgrading the global dbx CLI. */

import { trimmedTextSchema } from "@dbx-tools/shared-core";
import { z } from "zod";

export const UpdateOptionsSchema = z
  .object({
    version: trimmedTextSchema
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9._+-]*$/, "Expected a version or registry dist-tag.")
      .default("latest")
      .meta({ env: "UPDATE_VERSION", short: false })
      .describe("Version or dist-tag of the globally installed @dbx-tools/cli package."),
  })
  .strict()
  .describe("Options for upgrading the global dbx CLI.");

export type ResolvedUpdateOptions = z.output<typeof UpdateOptionsSchema>;
