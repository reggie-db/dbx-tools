/** Launch contract for the optional same-application dbx-slides process. */
import { z } from "zod";

/** Environment variable read by dbx-slides for broker authentication. */
export const SLIDES_CONNECTION_TOKEN_ENV = "DBX_SLIDES_POSTGRES_CONNECTION_BEARER_TOKEN";
/** Native dbx-slides persistent file storage directory environment key. */
export const SLIDES_FILE_STORAGE_ENV = "DBX_SLIDES_FILE_STORAGE_DIR";

/** Native dbx-slides connection sources that must never leak from the parent environment. */
export const SLIDES_CONNECTION_ENV = {
  uri: "DBX_SLIDES_POSTGRES_CONNECTION_URI",
  endpoint: "DBX_SLIDES_POSTGRES_CONNECTION_ENDPOINT",
  token: SLIDES_CONNECTION_TOKEN_ENV,
  tokenFile: "DBX_SLIDES_POSTGRES_CONNECTION_BEARER_TOKEN_FILE",
} as const;

/** Managed dbx-slides launch settings; secrets are supplied by the runtime. */
export const SlidesSidecarOptionsSchema = z
  .strictObject({
    cwd: z.string().trim().min(1).describe("Installed dbx-slides application's working directory."),
    fileStorageDir: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "Persistent per-user file storage directory; defaults to .dbx-tools/slides under the app working directory.",
      ),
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
              arg === "--file-storage-dir" ||
              arg.startsWith("--file-storage-dir=") ||
              arg === "--base-path" ||
              arg.startsWith("--base-path=") ||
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
