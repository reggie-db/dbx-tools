/**
 * Server-side offline fallback model ids.
 *
 * Catalog groups are deliberately absent here. When the catalog is unavailable
 * dbx-tools may retain a minimal ordered model floor, but it must not recreate
 * catalog-owned group membership or ordering.
 *
 * @module
 */

/** Last-resort Foundation Model API endpoint ids in general preference order. */
export const FALLBACK_MODEL_IDS: readonly string[] = [
  "databricks-claude-opus-4-8",
  "databricks-gpt-5-5-pro",
  "databricks-gemini-3-1-pro",
  "databricks-claude-sonnet-4-6",
  "databricks-gpt-5-5",
  "databricks-meta-llama-3-3-70b-instruct",
  "databricks-claude-haiku-4-5",
  "databricks-gpt-5-nano",
  "databricks-meta-llama-3-1-8b-instruct",
];
