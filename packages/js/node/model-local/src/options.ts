/**
 * Local model settings resolved from explicit values and the environment.
 *
 * @module
 */

import type { ConfigOptions } from "@dbx-tools/core";
import {
  durationSchema,
  listenAddressSchema,
  nonNegativeIntSchema,
  optionalTrimmedText,
  positiveIntSchema,
  trimmedTextSchema,
} from "@dbx-tools/shared-core";
import { z } from "zod";

const MINUTE_MS = 60_000;
const DEFAULT_LISTEN = { scheme: "tcp", host: "127.0.0.1", port: 11_434 } as const;

/**
 * Where settings are read from: the environment and `.env`. Bundle and App files
 * configure deployments, not this machine, and reading a bundle runs the CLI.
 */
export const localModelConfigOptions = {
  sources: ["env", "dotenv"],
} as const satisfies ConfigOptions;

/** `OLLAMA_HOST` also accepts an `http://` URL, whose default port is 80. */
function withoutHttpScheme(value: unknown): unknown {
  if (typeof value !== "string" || !/^http:\/\//i.test(value.trim())) return value;
  const url = new URL(value.trim());
  return `${url.hostname}:${url.port || 80}`;
}

/** Settings for the local Ollama server and its models. */
export const LocalModelOptionsSchema = z
  .object({
    listen: z
      .preprocess(
        withoutHttpScheme,
        listenAddressSchema({ ...DEFAULT_LISTEN, withDefault: false }).refine(
          (address) => !address.host.includes("/"),
          "Use host:port or an http:// URL.",
        ),
      )
      .default(DEFAULT_LISTEN)
      .describe("Ollama address. A non-loopback host is only connected to.")
      .meta({ env: "OLLAMA_HOST" }),
    modelsDirectory: optionalTrimmedText(
      "Where Ollama stores models. Defaults to ~/.ollama/models.",
    ).meta({ env: "OLLAMA_MODELS" }),
    contextLength: positiveIntSchema
      .default(8_192)
      .describe("Context length for fit estimates and for a server started here.")
      .meta({ env: "OLLAMA_CONTEXT_LENGTH" }),
    keepAlive: durationSchema()
      .default(5 * MINUTE_MS)
      .describe("How long a server started here keeps an idle model loaded.")
      .meta({ env: "MODEL_LOCAL_KEEP_ALIVE" }),
    idleTimeout: durationSchema({ min: 1_000 })
      .default(10 * MINUTE_MS)
      .describe("Stop a server started here after this long with no leases or loaded models.")
      .meta({ env: "MODEL_LOCAL_IDLE_TIMEOUT" }),
    minVersion: trimmedTextSchema
      .default("0.40.0")
      .describe("Oldest installed Ollama version to reuse.")
      .meta({ env: "MODEL_LOCAL_MIN_VERSION" }),
    diskReserveBytes: nonNegativeIntSchema
      .default(10 * 1_000 ** 3)
      .describe("Disk space that downloads must leave free.")
      .meta({ env: "MODEL_LOCAL_DISK_RESERVE_BYTES" }),
  })
  .describe("Local model server settings.");

/** Flags of the commands that may download, beside {@link LocalModelOptionsSchema}. */
export const LocalModelEnsureOptionsSchema = z
  .object({
    install: z
      .boolean()
      .default(true)
      .describe("Downloads of a missing runtime or model.")
      .meta({ env: "MODEL_LOCAL_INSTALL", short: false }),
    force: z
      .boolean()
      .default(false)
      .describe("Override of the memory fit check.")
      .meta({ env: "MODEL_LOCAL_FORCE", short: false }),
  })
  .describe("Download policy for local model commands.");

/** Explicit local model settings; omitted fields come from the environment or defaults. */
export type LocalModelOptions = z.input<typeof LocalModelOptionsSchema>;

/** Resolved local model settings. */
export type LocalModelSettings = z.output<typeof LocalModelOptionsSchema>;
