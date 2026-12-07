import { onParentTerminationSignal } from "@dbx-tools/core";
import type { ChildProcessResult } from "@dbx-tools/core";
import { type Logger, boundedRetryDelay, sleep, toError } from "@dbx-tools/shared-core";

const STABLE_CONNECTION_MS = 60_000;
/** How long to wait after a child start before the first public liveness probe. */
const DEFAULT_HEALTH_CHECK_GRACE_MS = 45_000;
/** Interval between public liveness probes while a child is running. */
const DEFAULT_HEALTH_CHECK_INTERVAL_MS = 30_000;
/** Consecutive failed probes required before killing a still-running child. */
const DEFAULT_HEALTH_CHECK_FAILURES = 2;

/** Handle used to stop a supervised child and its restart loop. */
export interface ProcessSupervisor {
  stop(): Promise<void>;
}

type ProcessOutcome = {
  code?: number | null;
  signal?: NodeJS.Signals | null;
  error?: unknown;
  /** Set when the supervisor killed the child after a failed liveness probe. */
  unhealthy?: true;
};

/** Retry, shutdown, and liveness policy for one supervised child process. */
export interface ProcessSupervisorOptions {
  name: string;
  logger: Logger;
  start: () => ChildProcessResult;
  retryDelaysMs?: readonly number[];
  /**
   * Optional public liveness probe. When it returns `false` while the child is
   * still running, the supervisor kills the child so the forever-loop restarts
   * it. Used by portr to recover from an edge that dropped the subdomain
   * registration while the local process kept running (see
   * `x-portr-error-reason: unregistered-subdomain`).
   */
  isHealthy?: () => boolean | Promise<boolean>;
  healthCheckGraceMs?: number;
  healthCheckIntervalMs?: number;
  healthCheckFailures?: number;
}

/** Supervise and restart a long-running child process until explicitly stopped. */
export function superviseProcessForever(options: ProcessSupervisorOptions): ProcessSupervisor {
  const controller = new AbortController();
  let child: ChildProcessResult | undefined;
  let stopping: Promise<void> | undefined;

  const terminateChild = (): Promise<void> => {
    const stoppingChild = child;
    if (!stoppingChild) return Promise.resolve();
    stopping ??= stoppingChild.shutdown().catch((error) => {
      options.logger.error(`${options.name} did not stop`, {
        error: toError(error),
      });
    });
    return stopping;
  };

  const abortRestartLoop = () => {
    if (!controller.signal.aborted) controller.abort();
  };

  const stop = async () => {
    abortRestartLoop();
    await terminateChild();
    stopParentSignal();
    process.off("exit", onProcessExit);
  };
  const onProcessExit = () => {
    void terminateChild();
  };
  process.once("exit", onProcessExit);
  const stopParentSignal = onParentTerminationSignal(() => {
    abortRestartLoop();
  });

  const run = async () => {
    let failures = 0;
    while (!controller.signal.aborted) {
      const startedAt = Date.now();
      let outcome: ProcessOutcome;
      try {
        child = options.start();
        stopping = undefined;
        outcome = await processOutcome(child, controller.signal, options, terminateChild);
      } catch (error) {
        outcome = { error: toError(error) };
      }
      if (controller.signal.aborted) return;
      child = undefined;
      if (Date.now() - startedAt >= STABLE_CONNECTION_MS) failures = 0;
      const delayMs = boundedRetryDelay(failures++, options.retryDelaysMs);
      options.logger.warn(`${options.name} stopped; retrying`, { ...outcome, delayMs });
      try {
        await sleep(delayMs, controller.signal);
      } catch {
        return;
      }
    }
  };

  void run().catch((error) =>
    options.logger.error(`${options.name} supervisor failed`, {
      error: toError(error),
    }),
  );
  return {
    stop,
  };
}

function processOutcome(
  child: ChildProcessResult,
  signal: AbortSignal,
  options: ProcessSupervisorOptions,
  terminateChild: () => Promise<void>,
): Promise<ProcessOutcome> {
  return new Promise((resolve) => {
    let settled = false;
    let healthTimer: ReturnType<typeof setTimeout> | undefined;
    let consecutiveFailures = 0;

    const finish = (outcome: ProcessOutcome) => {
      if (settled) return;
      settled = true;
      if (healthTimer) clearTimeout(healthTimer);
      void child.off("exit", onExit);
      void child.off("error", onError);
      signal.removeEventListener("abort", onAbort);
      resolve(outcome);
    };
    const onExit = (code: number | null, exitSignal: NodeJS.Signals | null) =>
      finish({ code, signal: exitSignal });
    const onError = (error: Error) => {
      finishAfterShutdown({ error });
    };
    const onAbort = () => {
      void terminateChild().then(() => finish({ signal: "SIGTERM" }));
    };

    const scheduleHealthCheck = (delayMs: number) => {
      if (!options.isHealthy || settled || signal.aborted) return;
      healthTimer = setTimeout(() => {
        void runHealthCheck();
      }, delayMs);
      healthTimer.unref?.();
    };

    const runHealthCheck = async () => {
      if (!options.isHealthy || settled || signal.aborted) return;
      let healthy = true;
      try {
        healthy = await options.isHealthy();
      } catch (error) {
        // A single probe error stays below the failure threshold, while repeated
        // timeouts still recover a child that is alive but no longer connected.
        options.logger.debug(`${options.name} health probe errored`, {
          error: toError(error),
        });
        healthy = false;
      }
      if (settled || signal.aborted) return;
      if (healthy) {
        consecutiveFailures = 0;
      } else {
        consecutiveFailures += 1;
        const threshold = options.healthCheckFailures ?? DEFAULT_HEALTH_CHECK_FAILURES;
        options.logger.warn(`${options.name} public endpoint unhealthy`, {
          consecutiveFailures,
          threshold,
        });
        if (consecutiveFailures >= threshold) {
          options.logger.warn(`${options.name} restarting after failed public liveness probes`);
          finishAfterShutdown({ unhealthy: true, signal: "SIGTERM" });
          return;
        }
      }
      scheduleHealthCheck(options.healthCheckIntervalMs ?? DEFAULT_HEALTH_CHECK_INTERVAL_MS);
    };

    const finishAfterShutdown = (outcome: ProcessOutcome) => {
      void child.shutdown().then(
        () => finish(outcome),
        (error) => {
          options.logger.error(`${options.name} did not stop`, {
            error: toError(error),
          });
          finish(outcome);
        },
      );
    };

    void child.once("exit", onExit);
    void child.once("error", onError);
    signal.addEventListener("abort", onAbort, { once: true });
    scheduleHealthCheck(options.healthCheckGraceMs ?? DEFAULT_HEALTH_CHECK_GRACE_MS);
  });
}
