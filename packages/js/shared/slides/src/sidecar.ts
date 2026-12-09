/** Launch contract for the optional same-application dbx-slides process. */
import { z } from "zod";

/** Local demo checkout used instead of installing a released slides application. */
export const SLIDES_SOURCE_DIR_ENV = "DBX_TOOLS_SLIDES_SOURCE_DIR";

/** Environment variable read by dbx-slides for broker authentication. */
export const SLIDES_CONNECTION_TOKEN_ENV = "DBX_SLIDES_POSTGRES_CONNECTION_BEARER_TOKEN";
/** Native dbx-slides persistent file storage directory environment key. */
export const SLIDES_FILE_STORAGE_ENV = "DBX_SLIDES_FILE_STORAGE_DIR";
/** Native dbx-slides schema selection environment key. */
export const SLIDES_POSTGRES_SCHEMA_ENV = "DBX_SLIDES_POSTGRES_SCHEMA";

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
    cwd: z
      .string()
      .trim()
      .min(1)
      .describe("dbx-slides checkout or installed application's working directory for bun run."),
    fileStorageDir: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe(
        "Persistent per-user file storage directory; defaults to .dbx-tools/slides under the app working directory.",
      ),
    postgresSchema: z
      .string()
      .trim()
      .regex(/^[A-Za-z_][A-Za-z0-9_$]{0,62}$/)
      .default("dbx_slides")
      .describe("Dedicated PostgreSQL schema shared by local and deployed app storage identities."),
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
              arg === "--postgres-schema" ||
              arg.startsWith("--postgres-schema=") ||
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
      .describe("Maximum time to wait for dbx-slides MCP readiness."),
  })
  .describe("Start one managed dbx-slides process on demand with app-owned Lakebase credentials.");

/** Configuration accepted for a managed dbx-slides process. */
export type SlidesSidecarOptions = z.input<typeof SlidesSidecarOptionsSchema>;
