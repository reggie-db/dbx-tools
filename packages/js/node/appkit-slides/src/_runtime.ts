/** Process supervision for a managed slides service. */
import { join } from "node:path";
import { bunExecutable, spawn, type ChildProcessResult } from "@dbx-tools/core";
import { poll } from "@dbx-tools/shared-core";
import {
  SLIDES_CONNECTION_TOKEN_ENV,
  SLIDES_CONNECTION_ENV,
  SLIDES_FILE_STORAGE_ENV,
  SLIDES_POSTGRES_SCHEMA_ENV,
  SlidesSidecarOptionsSchema,
  slidesServiceHealthUrl,
  type SlidesSidecarOptions,
} from "@dbx-tools/shared-slides";

/** In-process inputs for starting one slides service. */
export interface SlidesSidecarRuntimeOptions {
  /** Serialized command configuration owned by the shared slides contract. */
  readonly config: SlidesSidecarOptions;
  /** Reserved loopback address for the managed service. */
  readonly serviceUrl: URL;
  /** App-owned credential endpoint, using the native server's actual listening port. */
  readonly connectionEndpoint?: URL;
  /** Ephemeral credential supplied through the child environment only. */
  readonly bearerToken?: string;
  /** Cancels startup when AppKit stops. */
  readonly signal: AbortSignal;
}

/** Keep the awaitable native process handle inside a non-thenable result. */
export interface SlidesSidecar {
  readonly child: ChildProcessResult;
}

const HEALTH_CHECK_INTERVAL_MS = 200;

/** Start a Bun task and return only after native MCP readiness succeeds. */
export async function createSlidesSidecar(
  options: SlidesSidecarRuntimeOptions,
): Promise<SlidesSidecar> {
  const parsed = SlidesSidecarOptionsSchema.parse(options.config);
  if ((options.connectionEndpoint === undefined) !== (options.bearerToken === undefined)) {
    throw new Error("Slides broker endpoint and token must be supplied together.");
  }
  const env = { ...process.env };
  // File-backed mode must not accidentally inherit another process's broker token.
  for (const name of Object.values(SLIDES_CONNECTION_ENV)) delete env[name];
  if (options.bearerToken !== undefined) {
    env[SLIDES_CONNECTION_TOKEN_ENV] = options.bearerToken;
  }
  delete env[SLIDES_FILE_STORAGE_ENV];
  delete env[SLIDES_POSTGRES_SCHEMA_ENV];
  const controller = new AbortController();
  const signal = AbortSignal.any([options.signal, controller.signal]);
  let child: ChildProcessResult | undefined;
  try {
    signal.throwIfAborted();
    child = spawn(
      bunExecutable(),
      [
        "run",
        parsed.task,
        ...parsed.args,
        "--port",
        options.serviceUrl.port,
        "--base-path",
        options.serviceUrl.pathname.replace(/\/$/, ""),
        ...(options.connectionEndpoint
          ? [
              "--postgres-connection-endpoint",
              options.connectionEndpoint.href,
              "--postgres-schema",
              parsed.postgresSchema,
            ]
          : [
              "--file-storage-dir",
              parsed.fileStorageDir ?? join(process.cwd(), ".dbx-tools", "slides"),
            ]),
      ],
      {
        cwd: parsed.cwd,
        env,
        stdin: "ignore",
        stdout: "ignore",
        stderr: "ignore",
        detached: false,
        forwardTerminationSignals: false,
        check: false,
      },
    );
    await Promise.race([
      waitForSlidesHealth(options.serviceUrl, parsed.startupTimeoutMs, signal),
      child.then(() => {
        throw new Error("Slides sidecar exited before becoming ready.");
      }),
    ]);
    return { child };
  } catch {
    // Neither child output nor caller-provided abort reasons belong in startup errors.
    await child?.shutdown().catch(() => undefined);
    throw new Error("Slides sidecar did not become ready.");
  } finally {
    controller.abort();
  }
}

async function waitForSlidesHealth(
  serviceUrl: URL,
  timeoutMs: number,
  signal: AbortSignal,
): Promise<void> {
  for await (const healthy of poll(
    async ({ signal: pollSignal }) => {
      try {
        const response = await fetch(slidesServiceHealthUrl(serviceUrl), {
          signal: pollSignal,
        });
        await response.body?.cancel();
        return response.ok;
      } catch (error) {
        if (pollSignal.aborted) throw error;
        return false;
      }
    },
    {
      intervalMs: HEALTH_CHECK_INTERVAL_MS,
      timeoutMs,
      signal,
      predicate: (ready) => !ready,
    },
  )) {
    if (healthy) return;
  }
}
