/** Launch contract for the optional same-application dbx-slides process. */
import { z } from "zod";

/** Environment variable read by dbx-slides for broker authentication. */
export const SLIDES_CONNECTION_TOKEN_ENV = "TURBOSLIDE_POSTGRES_CONNECTION_BEARER_TOKEN";

/** Managed dbx-slides launch settings; secrets are supplied by the runtime. */
export const SlidesSidecarOptionsSchema = z
  .strictObject({
    cwd: z.string().trim().min(1).describe("Installed dbx-slides application's working directory."),
    task: z.string().trim().min(1).default("server").describe("Bun script that starts dbx-slides."),
    args: z
      .array(z.string().describe("One additional dbx-slides command-line argument."))
      .default([])
      .refine(
        (args) =>
          !args.some(
            (arg) =>
              arg === "--" ||
              arg === "--port" ||
              arg.startsWith("--port=") ||
              arg.startsWith("--postgres-connection-"),
          ),
        "The plugin owns port, PostgreSQL target, and broker authentication arguments.",
      )
      .describe("Additional arguments such as --deck; managed connection arguments cannot change."),
    startupTimeoutMs: z
      .number()
      .int()
      .positive()
      .default(60_000)
      .describe("Maximum time to wait for the dbx-slides HTTP listener to become ready."),
  })
  .describe("Start one managed dbx-slides process on demand with app-owned Lakebase credentials.");

/** Configuration accepted for a managed dbx-slides process. */
export type SlidesSidecarOptions = z.input<typeof SlidesSidecarOptionsSchema>;
