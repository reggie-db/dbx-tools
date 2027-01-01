/**
 * Download checks: any sync or async function of a {@link ModelCheckContext}.
 *
 * Compose them with `predicate.createAsync` from `@dbx-tools/shared-core`.
 *
 * @module
 */

import { isDatabricksAppEnv, log } from "@dbx-tools/shared-core";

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

/** Refuses downloads inside Databricks Apps. */
export const notDatabricksApp: ModelCheck = ({ reject }) =>
  !isDatabricksAppEnv() || reject("running in Databricks Apps");

/** Requires room for the download while keeping `reserveBytes` free. */
export function enoughDisk(reserveBytes?: number): ModelCheck {
  return async ({ model, downloadBytes, disk, reject }) => {
    const [bytes, space] = await Promise.all([downloadBytes(), disk()]);
    const needed = (bytes ?? 0) + (reserveBytes ?? space.reserveBytes);
    return (
      space.freeBytes >= needed ||
      reject(
        `${model} needs ${formatGib(needed)} free at ${space.path}, found ${formatGib(space.freeBytes)}`,
      )
    );
  };
}

/** Refuses a model estimated to be too large. An unavailable estimate passes with a warning. */
export const fits: ModelCheck = async ({ model, fit, reject }) => {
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
};

/** Checks applied unless a request replaces them. */
export const defaults: readonly ModelCheck[] = [notDatabricksApp, enoughDisk(), fits];
