/** Bounded export execution, scratch lifecycle, fencing, and observation. */
import {
  PresentationArtifactManifestSchema,
  type PresentationArtifactManifest,
} from "@dbx-tools/shared-presentation";
import type { PresentationOperationStore } from "./operations.ts";

export async function withPresentationDeadline<T>(
  task: (signal: AbortSignal) => Promise<T>,
  options: {
    readonly deadlineMs: number;
    readonly signal?: AbortSignal;
    readonly timeoutSignal?: AbortSignal;
  },
): Promise<T> {
  if (!Number.isSafeInteger(options.deadlineMs) || options.deadlineMs <= 0) {
    throw new TypeError("Presentation deadline must be a positive finite integer.");
  }
  const timeout = options.timeoutSignal ?? AbortSignal.timeout(options.deadlineMs);
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout;
  signal.throwIfAborted();
  const result = await task(signal);
  signal.throwIfAborted();
  return result;
}

export interface DisposableExportScratch {
  readonly path: string;
  dispose(): Promise<void>;
}

export class PresentationExportExecutor {
  private active = 0;
  private readonly waiters: Array<() => void> = [];

  constructor(
    private readonly operations: PresentationOperationStore,
    private readonly maxConcurrent: number,
    private readonly createScratch: () => Promise<DisposableExportScratch>,
  ) {
    if (!Number.isSafeInteger(maxConcurrent) || maxConcurrent <= 0) {
      throw new TypeError("Presentation export capacity must be a positive integer.");
    }
  }

  async run(
    scope: string,
    operationId: string,
    task: (context: {
      readonly scratch: DisposableExportScratch;
      readonly signal: AbortSignal;
      readonly attempt: number;
    }) => Promise<PresentationArtifactManifest>,
    publish: (artifact: PresentationArtifactManifest) => Promise<void>,
    signal: AbortSignal,
  ): Promise<PresentationArtifactManifest> {
    await this.acquire(signal);
    const attempt = await this.operations.beginAttempt(scope, operationId);
    const scratch = await this.createScratch();
    try {
      const artifact = PresentationArtifactManifestSchema.parse(
        await task({ scratch, signal, attempt }),
      );
      signal.throwIfAborted();
      if (!(await this.operations.canPublish(scope, operationId, attempt))) {
        throw new Error("Presentation export attempt is no longer current.");
      }
      await publish(artifact);
      if (!(await this.operations.finishAttempt(scope, operationId, attempt, "succeeded"))) {
        throw new Error("Presentation export completed after its publication fence expired.");
      }
      return artifact;
    } catch (error) {
      await this.operations.finishAttempt(
        scope,
        operationId,
        attempt,
        signal.aborted ? "cancelled" : "failed",
      );
      throw error;
    } finally {
      await scratch.dispose();
      this.release();
    }
  }

  private async acquire(signal: AbortSignal): Promise<void> {
    if (this.active < this.maxConcurrent) {
      this.active += 1;
      return;
    }
    await new Promise<void>((resolve, reject) => {
      const ready = () => {
        signal.removeEventListener("abort", aborted);
        this.active += 1;
        resolve();
      };
      const aborted = () => {
        const index = this.waiters.indexOf(ready);
        if (index >= 0) this.waiters.splice(index, 1);
        reject(signal.reason);
      };
      signal.addEventListener("abort", aborted, { once: true });
      this.waiters.push(ready);
    });
  }

  private release(): void {
    this.active -= 1;
    this.waiters.shift()?.();
  }
}

export type PresentationObservedExport =
  | { state: "pending" | "running" | "failed" | "cancelled" }
  | { state: "succeeded"; artifact: PresentationArtifactManifest }
  | { state: "unknown"; retryable: true; message: string };

/** Bounded observer retries classify observation loss separately from job failure. */
export async function observePresentationExport(
  request: (signal: AbortSignal) => Promise<unknown>,
  options: { readonly attempts: number; readonly signal: AbortSignal },
): Promise<PresentationObservedExport> {
  if (!Number.isSafeInteger(options.attempts) || options.attempts <= 0) {
    throw new TypeError("Presentation export observer attempts must be positive.");
  }
  let lastError: unknown;
  for (let attempt = 0; attempt < options.attempts; attempt++) {
    options.signal.throwIfAborted();
    try {
      const value = await request(options.signal);
      if (!value || typeof value !== "object" || !("state" in value)) {
        throw new Error("Presentation export status response is malformed.");
      }
      const state = (value as { state: string }).state;
      if (state === "succeeded") {
        const artifact = PresentationArtifactManifestSchema.safeParse(
          (value as { artifact?: unknown }).artifact,
        );
        if (!artifact.success) {
          throw new Error("Presentation export succeeded without a complete artifact report.");
        }
        return { state: "succeeded", artifact: artifact.data };
      }
      if (
        state === "pending" ||
        state === "running" ||
        state === "failed" ||
        state === "cancelled"
      ) {
        return { state };
      }
      throw new Error(`Unknown presentation export state: ${state}`);
    } catch (error) {
      lastError = error;
    }
  }
  return {
    state: "unknown",
    retryable: true,
    message: lastError instanceof Error ? lastError.message : "Export status is unavailable.",
  };
}
