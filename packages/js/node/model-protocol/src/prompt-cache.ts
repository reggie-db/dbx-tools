/**
 * Prompt-cache signals for Databricks model requests, applied to the final
 * upstream body after any protocol translation.
 *
 * Measured against Databricks endpoints:
 *
 * - Responses endpoints (serving, Codex AI Gateway, Unity Gateway Unified
 *   Responses) accept `prompt_cache_key` for every model. GPT caches without it;
 *   Claude on Unified Responses caches only with it.
 * - Chat Completions accepts `prompt_cache_key` for GPT, which caches without it,
 *   and rejects it for Claude with HTTP 400, so only GPT requests get it.
 * - Anthropic Messages rejects `prompt_cache_key` and caches only with
 *   `cache_control`. A request-level `cache_control` makes Claude cache the
 *   prompt prefix; it is added only when the client placed no breakpoints.
 *
 * A client's own `prompt_cache_key` or `cache_control` is never replaced.
 *
 * @module
 */

import { policy } from "@dbx-tools/model";
import { isRecord, parseRecord } from "@dbx-tools/shared-core";

/** Request-level Anthropic cache breakpoint. */
const EPHEMERAL_CACHE = { type: "ephemeral" } as const;

/** Endpoint family that decides which prompt-cache signal a body needs. */
export type PromptCacheEndpoint = "responses" | "chat-completions" | "anthropic-messages";

/** Endpoint family of a Databricks model request URL, or undefined for any other URL. */
export function promptCacheEndpoint(url: string | URL): PromptCacheEndpoint | undefined {
  let path: string;
  try {
    path = new URL(url).pathname.replace(/\/+$/, "");
  } catch {
    return undefined;
  }
  if (path.endsWith("/responses")) return "responses";
  if (path.endsWith("/chat/completions")) return "chat-completions";
  if (path.endsWith("/anthropic/v1/messages")) return "anthropic-messages";
  return undefined;
}

/**
 * Return `body` with the prompt-cache signal its endpoint needs, or `body` itself
 * when it already has one or none applies. `key` routes cached prefixes; pass a
 * stable per-conversation value such as a session or thread id.
 */
export function withPromptCache(
  endpoint: PromptCacheEndpoint | undefined,
  body: Readonly<Record<string, unknown>>,
  key: string | undefined,
): Readonly<Record<string, unknown>> {
  switch (endpoint) {
    case "responses":
      return key && body.prompt_cache_key === undefined ? { ...body, prompt_cache_key: key } : body;
    case "chat-completions":
      return key &&
        body.prompt_cache_key === undefined &&
        typeof body.model === "string" &&
        policy.modelFamily(body.model) === policy.ModelFamily.Gpt
        ? { ...body, prompt_cache_key: key }
        : body;
    case "anthropic-messages":
      return body.cache_control === undefined && !hasBlockCacheControl(body)
        ? { ...body, cache_control: EPHEMERAL_CACHE }
        : body;
    default:
      return body;
  }
}

/** Whether a client already placed Anthropic cache breakpoints on blocks. */
function hasBlockCacheControl(body: Readonly<Record<string, unknown>>): boolean {
  const marked = (blocks: unknown): boolean =>
    Array.isArray(blocks) &&
    blocks.some((block) => isRecord(block) && block.cache_control !== undefined);
  if (marked(body.system) || marked(body.tools)) return true;
  return (
    Array.isArray(body.messages) &&
    body.messages.some((message) => isRecord(message) && marked(message.content))
  );
}

/** Fetch signature the AI SDK providers call. */
export type PromptCacheFetch = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

/**
 * Wrap `fetch` so every JSON request to a Databricks model endpoint carries its
 * prompt-cache signal. Requests with a non-string body or another URL pass
 * through unchanged.
 */
export function promptCacheFetch(
  fetch: PromptCacheFetch,
  key: string | undefined,
): PromptCacheFetch {
  return (input, init) => {
    const endpoint = promptCacheEndpoint(input instanceof Request ? input.url : input);
    if (!endpoint || typeof init?.body !== "string") return fetch(input, init);
    const body = parseRecord(init.body);
    if (!body) return fetch(input, init);
    const cached = withPromptCache(endpoint, body, key);
    return cached === body
      ? fetch(input, init)
      : fetch(input, { ...init, body: JSON.stringify(cached) });
  };
}
