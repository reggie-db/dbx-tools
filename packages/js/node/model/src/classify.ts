/**
 * Model capability and identity helpers.
 *
 * Model group identity and membership are owned by
 * `@dbx-tools/dbx-model-catalog`. This module keeps only dbx-tools policy that
 * is not part of that contract: conservative tool fallbacks and version
 * ordering for fuzzy model selection.
 *
 * @module
 */

import type { EndpointCapabilities, ServingEndpointSummary } from "@dbx-tools/shared-model";

/** Task hint Databricks stamps on chat completion endpoints. */
const CHAT_TASK = "llm/v1/chat";

/** Task hint Databricks stamps on embedding endpoints. */
const EMBEDDING_TASK = "llm/v1/embeddings";

/**
 * Provider families verified against Databricks Responses/Open Responses with
 * both a forced function call and a stateless `function_call_output` replay.
 */
export function supportsToolsByFamily(name: string): boolean {
  const n = name.toLowerCase();
  if (n.includes("gemini") || n.includes("gpt-oss")) return false;
  return (
    n.includes("claude") ||
    n.includes("gpt") ||
    n.includes("qwen") ||
    n.includes("glm") ||
    n.includes("llama")
  );
}

/**
 * Derive endpoint capabilities from catalog type, Databricks task metadata,
 * and the explicit tools signal. Unknown endpoints are not assumed to be chat
 * models.
 */
export function endpointCapabilities(endpoint: ServingEndpointSummary): EndpointCapabilities {
  const embedding = endpoint.catalog?.type === "embedding" || endpoint.task === EMBEDDING_TASK;
  const chat = !embedding && (endpoint.catalog?.type === "chat" || endpoint.task === CHAT_TASK);
  const tools = chat && (endpoint.supportsTools ?? supportsToolsByFamily(endpoint.name));
  return { chat, embedding, tools };
}

/** Numeric `[major, minor, patch]` version parsed from an endpoint name. */
export function versionTuple(name: string): [number, number, number] {
  const start = name.search(/\d/);
  if (start < 0) return [0, 0, 0];
  const nums = name
    .slice(start)
    .split(/[^a-z0-9]+/i)
    .map((chunk) => chunk.match(/^\d+/)?.[0])
    .filter((digits): digits is string => digits !== undefined)
    .map(Number);
  return [nums[0] ?? 0, nums[1] ?? 0, nums[2] ?? 0];
}

/** Compare version tuples component-wise with missing parts as zero. */
export function compareVersionTuples(left: readonly number[], right: readonly number[]): number {
  const length = Math.max(left.length, right.length, 3);
  for (let index = 0; index < length; index += 1) {
    const diff = (left[index] ?? 0) - (right[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
