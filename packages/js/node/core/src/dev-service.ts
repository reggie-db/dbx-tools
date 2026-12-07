/**
 * Development services that a restart supervisor starts once and keeps alive
 * across backend restarts.
 *
 * A backend restart under `dev:watch` replaces one process tree. Some local
 * processes, such as a public tunnel client or a database, should live for the
 * whole development session instead. A {@link DevService} is started before the
 * first backend start, can export environment for every backend start, and is
 * stopped only when the supervisor exits.
 *
 * @example
 * // services.ts, selected with `dev:watch --watch-service ./services.ts`
 * import { commandDevService } from "@dbx-tools/core";
 *
 * export default commandDevService({
 *   name: "postgres",
 *   command: ["docker", "run", "--rm", "-p", "5432:5432", "postgres:17"],
 *   env: { PGHOST: "127.0.0.1", PGPORT: "5432" },
 * });
 *
 * @module
 */

import { addAbortListener } from "node:events";
import { log, sleep, toError } from "@dbx-tools/shared-core";
import { spawn, type ChildProcessResult, type ExecOptions } from "./exec.ts";

const logger = log.logger("core:dev-service");
const READY_POLL_MS = 250;
const DEFAULT_READY_TIMEOUT_MS = 60_000;

/** What a supervisor hands a {@link DevService} when starting it. */
export interface DevServiceContext {
  /** Working directory of the supervisor. */
  readonly cwd: string;
  /**
   * Local port the supervised backend listens on for the supervisor's lifetime,
   * when the supervisor knows it.
   */
  readonly appPort?: number;
  /** Aborted when the supervisor begins shutting down. */
  readonly signal: AbortSignal;
}

/** A started {@link DevService}. */
export interface DevServiceHandle {
  /** Environment merged into every backend start while the service runs. */
  readonly env?: Readonly<Record<string, string>>;
  /** Stop the service and everything it started. Safe to call more than once. */
  stop(): Promise<void>;
}

/** A process or resource kept alive across backend restarts. */
export interface DevService {
  /** Short name used in supervisor logs. */
  readonly name: string;
  /**
   * Start the service and resolve once the backend can use it, or resolve to
   * `undefined` when the service is not configured in this environment.
   */
  start(context: DevServiceContext): Promise<DevServiceHandle | undefined>;
}

/** Whether a value satisfies the {@link DevService} shape. */
export function isDevService(value: unknown): value is DevService {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as DevService).name === "string" &&
    typeof (value as DevService).start === "function"
  );
}

/** Options for {@link commandDevService}. */
export interface CommandDevServiceOptions {
  /** Short name used in logs. */
  readonly name: string;
  /** Executable and arguments. */
  readonly command: readonly [string, ...string[]];
  /** Working directory; defaults to the supervisor's. */
  readonly cwd?: string;
  /** Extra environment for the service process. */
  readonly processEnv?: Readonly<Record<string, string>>;
  /** Environment exported to every backend start. */
  readonly env?: Readonly<Record<string, string>>;
  /** Readiness predicate polled until it returns `true`. */
  readonly ready?: () => boolean | Promise<boolean>;
  /** Maximum time to wait for {@link ready}. Defaults to 60 seconds. */
  readonly readyTimeoutMs?: number;
  /** Process-tree termination policy for {@link DevServiceHandle.stop}. */
  readonly termination?: Pick<ExecOptions, "terminateTimeout" | "killTimeout">;
}

/**
 * A {@link DevService} backed by one command. The process is started once and
 * stopped with its process tree; an unexpected exit is logged, not restarted.
 */
export function commandDevService(options: CommandDevServiceOptions): DevService {
  return {
    name: options.name,
    async start(context) {
      context.signal.throwIfAborted();
      const [command, ...args] = options.command;
      const child = spawn(command, args, {
        cwd: options.cwd ?? context.cwd,
        env: { ...process.env, ...options.processEnv },
        stdin: "ignore",
        stdout: "inherit",
        stderr: "inherit",
        check: false,
        detached: false,
        ...options.termination,
      });
      let exited = false;
      let stopping: Promise<void> | undefined;
      const stop = (): Promise<void> => (stopping ??= child.shutdown());
      void child.then(
        ({ exitCode }) => {
          exited = true;
          if (!stopping) logger.warn(`${options.name} exited with code ${exitCode}`);
        },
        (err) => {
          exited = true;
          if (!stopping) logger.error(`${options.name} failed`, { error: toError(err) });
        },
      );
      try {
        await new Promise<void>((resolve, reject) => {
          const subscription = addAbortListener(context.signal, () =>
            reject(context.signal.reason),
          );
          void waitUntilReady(options, child, () => exited, context.signal)
            .then(resolve, reject)
            .finally(() => subscription[Symbol.dispose]());
        });
        context.signal.throwIfAborted();
      } catch (err) {
        await stop();
        throw err;
      }
      return { env: options.env, stop };
    },
  };
}

async function waitUntilReady(
  options: CommandDevServiceOptions,
  child: ChildProcessResult,
  hasExited: () => boolean,
  signal: AbortSignal,
): Promise<void> {
  const ready = options.ready;
  if (!ready) return;
  const deadline = Date.now() + (options.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS);
  for (;;) {
    signal.throwIfAborted();
    if (hasExited()) throw new Error(`${options.name} exited before it was ready`);
    if (await ready()) return;
    if (Date.now() >= deadline) {
      throw new Error(
        `${options.name} was not ready within ${options.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS}ms (pid ${child.pid})`,
      );
    }
    await sleep(READY_POLL_MS, signal);
  }
}
