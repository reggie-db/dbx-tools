import {
  ReasoningEffort as ReasoningEffortValue,
  type ReasoningEffort,
} from "@dbx-tools/shared-model";
import { readStoredItem, writeStoredItem, type StorageLike } from "@dbx-tools/ui/react";

/** Default reasoning on for capable models while preserving an explicit off choice. */
export const defaultReasoningEffort = (
  efforts: readonly ReasoningEffort[],
): ReasoningEffort | undefined =>
  efforts.includes(ReasoningEffortValue.Medium)
    ? ReasoningEffortValue.Medium
    : efforts.find((effort) => effort !== ReasoningEffortValue.None);

/** Namespace the last-selected model by plugin mount and agent. */
export const modelStorageKey = (basePath: string, agentId: string): string =>
  `dbx-mastra-model:${basePath}:${agentId}`;

/** Read the last-selected model, tolerating unavailable browser storage. */
export const readStoredModel = (key: string, storage?: StorageLike): string =>
  readStoredItem(key, storage) ?? "";

/** Persist the selected model, including the empty server-default choice. */
export const storeSelectedModel = (key: string, model: string, storage?: StorageLike): void =>
  void writeStoredItem(key, model, storage);
