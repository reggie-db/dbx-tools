/**
 * Download checks: any sync or async function of a {@link ModelCheckContext}.
 *
 * The built-in checks are `predicate.createAsync` predicates, so they compose
 * with `.and()`, `.or()` and `.negate()`.
 *
 * @module
 */

import { isDatabricksAppEnv, log, predicate } from "@dbx-tools/shared-core";

import { formatGib, type Hardware, type ModelFit } from "./model-fit.ts";

const logger = log.logger("model-local:checks");

/** Free space where models are stored. */
export interface DiskSpace {
  readonly path: string;
  readonly freeBytes: number;
  /** Space that must remain free after a download. */
  readonly reserveBytes: number;
}

/** What a check can ask about the model about to be downloaded. Lookups are lazy and cached. */
export interface ModelCheckContext {
  readonly model: string;
  /** An Ollama server is running or a usable executable is installed. */
  ollamaInstalled(): Promise<boolean>;
  hardware(): Promise<Hardware>;
  disk(): Promise<DiskSpace>;
  /** Registry size of the model, or `undefined` when it cannot be read. */
  downloadBytes(): Promise<number | undefined>;
  fit(): Promise<ModelFit>;
  /** Record why the check failed. Returns `false` so a check can return it directly. */
  reject(reason: string): false;
}

/** A download check. A truthy result allows the download. */
export type ModelCheck = (context: ModelCheckContext) => unknown;

const check = predicate.createAsync<ModelCheckContext>;

/** Refuses downloads inside Databricks Apps. */
export const notDatabricksApp = check(
  ({ reject }) => !isDatabricksAppEnv() || reject("running in Databricks Apps"),
);

/**
 * Passes when Ollama is already there. Alone it forbids installing Ollama while
 * still allowing model downloads; `ollamaInstalled.or(other)` applies `other`
 * only when Ollama would have to be installed.
 */
export const ollamaInstalled = check(
  async (context) => (await context.ollamaInstalled()) || context.reject("Ollama is not installed"),
);

/** Requires room for the download while keeping `reserveBytes` free. */
export function enoughDisk(reserveBytes?: number) {
  return check(async ({ model, downloadBytes, disk, reject }) => {
    const [bytes, space] = await Promise.all([downloadBytes(), disk()]);
    const needed = (bytes ?? 0) + (reserveBytes ?? space.reserveBytes);
    return (
      space.freeBytes >= needed ||
      reject(
        `${model} needs ${formatGib(needed)} free at ${space.path}, found ${formatGib(space.freeBytes)}`,
      )
    );
  });
}

/** Refuses a model estimated to be too large. An unavailable estimate passes with a warning. */
export const fits = check(async ({ model, fit, reject }) => {
  const result = await fit();
  if (result.verdict === "unknown") {
    logger.warn("memory estimate unavailable; allowing download", { model });
  }
  return (
    result.verdict !== "too-large" ||
    reject(
      `${model} needs ${formatGib(result.requiredBytes ?? 0)} of memory, budget ${formatGib(result.budgetBytes)}`,
    )
  );
});

/** Checks applied unless a request replaces them. */
export const defaults: readonly ModelCheck[] = [notDatabricksApp, enoughDisk(), fits];
