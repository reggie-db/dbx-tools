/**
 * Calling a Model Serving endpoint directly over HTTP.
 *
 * The SDK's `servingEndpoints.query` covers the typed request shapes, but an
 * OpenAI-compatible caller (a proxy, a passthrough route, a streaming client)
 * needs to issue its own `fetch` against Databricks' OpenAI-shaped URLs with
 * an OpenAI body. That needs exactly two things the SDK doesn't hand out
 * directly: the URL ({@link invocationsUrl} / {@link responsesUrl} /
 * {@link openResponsesUrl}) and a currently-valid set of auth headers
 * ({@link authHeaders}).
 *
 * Auth is delegated entirely to the Databricks SDK: `config.authenticate`
 * re-runs the configured credential provider on every call and refreshes the
 * underlying OAuth / PAT token when it is close to expiry, so a caller never
 * manages token lifetimes itself - mint headers per request and each one is
 * signed with a valid bearer token.
 *
 * @module
 */

import { urlBuilder } from "@dbx-tools/shared-core";

/**
 * Path segment appended to a serving endpoint for OpenAI-compatible chat
 * requests. Databricks routes `/serving-endpoints/<name>/invocations` to the
 * endpoint's Chat Completions surface (`messages` in, `choices` out). Some
 * models (notably Codex) reject this path and require {@link responsesUrl}.
 */
export const INVOCATIONS_SUFFIX = "invocations";

/** Workspace Model Serving root path used by provider base URLs. */
export const SERVING_ENDPOINTS_PATH = "serving-endpoints";

/**
 * Workspace-level OpenAI Responses API path. Body carries `model` (endpoint
 * id); used by GPT / Codex models that speak Responses natively.
 */
export const RESPONSES_PATH = `${SERVING_ENDPOINTS_PATH}/responses`;

/**
 * Workspace-level Open Responses API path - the cross-provider Responses
 * surface (Claude, Gemini, …) that OpenAI `/responses` does not cover.
 */
export const OPEN_RESPONSES_PATH = `${SERVING_ENDPOINTS_PATH}/open-responses`;

/**
 * Workspace-level OpenAI Chat Completions path. Body carries `model` (endpoint
 * id), unlike {@link invocationsUrl} which names the endpoint in the URL. Use
 * this when the caller has a model id rather than a per-endpoint route - e.g.
 * attaching a provider tool spec to whichever endpoint was resolved.
 */
export const CHAT_COMPLETIONS_PATH = `${SERVING_ENDPOINTS_PATH}/chat/completions`;

/** Unity Gateway OpenAI Responses path used by Codex-compatible model services. */
export const AI_GATEWAY_CODEX_RESPONSES_PATH = "ai-gateway/codex/v1/responses";

/** Unified Responses base path used for provider-agnostic model services. */
export const UNIFIED_RESPONSES_BASE_PATH = "ai-gateway/mlflow/v1";

/** Unified Responses request path used for provider-agnostic model services. */
export const UNIFIED_RESPONSES_PATH = `${UNIFIED_RESPONSES_BASE_PATH}/responses`;

/** Unity Gateway model-service listing path. */
export const MODEL_SERVICES_PATH = `${UNIFIED_RESPONSES_BASE_PATH}/models`;

/** Workspace Anthropic provider root path. */
export const ANTHROPIC_BASE_PATH = `${SERVING_ENDPOINTS_PATH}/anthropic/v1`;

/** Unity Gateway Anthropic provider root path for gateway-only model services. */
export const UNITY_GATEWAY_ANTHROPIC_BASE_PATH = "ai-gateway/anthropic/v1";

/** Workspace Anthropic Messages path for native Claude requests. */
export const ANTHROPIC_MESSAGES_PATH = `${ANTHROPIC_BASE_PATH}/messages`;

/** Workspace-native Gemini API root used by image-generation models. */
export const GEMINI_BASE_PATH = "ai-gateway/gemini/v1beta";

/** Workspace Model Serving root URL used by OpenAI-compatible providers. */
export function servingEndpointsUrl(host: string): string {
  return urlBuilder(host)!.withPathReplace(SERVING_ENDPOINTS_PATH).toString();
}

/**
 * The OpenAI-compatible chat-completions invocations URL for an endpoint id.
 *
 * @param host - Workspace host, e.g. `https://my-workspace.cloud.databricks.com/`.
 *   Pass the value resolved from `client.config.getHost()`.
 * @param endpoint - Endpoint id (already resolved; not fuzzy-matched here).
 */
export function invocationsUrl(host: string, endpoint: string): string {
  return new URL(
    `${SERVING_ENDPOINTS_PATH}/${encodeURIComponent(endpoint)}/${INVOCATIONS_SUFFIX}`,
    host,
  ).toString();
}

/** Workspace OpenAI Responses API URL (`POST`, model in the body). */
export function responsesUrl(host: string): string {
  return new URL(RESPONSES_PATH, host).toString();
}

/** Workspace Open Responses API URL (`POST`, model in the body). */
export function openResponsesUrl(host: string): string {
  return new URL(OPEN_RESPONSES_PATH, host).toString();
}

/** Workspace OpenAI Chat Completions URL (`POST`, model in the body). */
export function chatCompletionsUrl(host: string): string {
  return new URL(CHAT_COMPLETIONS_PATH, host).toString();
}

/** Unity Gateway Codex Responses URL (`POST`, model service in the body). */
export function aiGatewayCodexResponsesUrl(host: string): string {
  return new URL(AI_GATEWAY_CODEX_RESPONSES_PATH, host).toString();
}

/** Databricks Unified Responses provider base URL. */
export function unifiedResponsesBaseUrl(host: string): string {
  return urlBuilder(host)!.withPathReplace(UNIFIED_RESPONSES_BASE_PATH).toString();
}

/** Databricks Unified Responses request URL (`POST`, model service in the body). */
export function unifiedResponsesUrl(host: string): string {
  return new URL(UNIFIED_RESPONSES_PATH, host).toString();
}

/** Unity Gateway model-service listing URL (`GET`). */
export function modelServicesUrl(host: string): string {
  return new URL(MODEL_SERVICES_PATH, host).toString();
}

/** Workspace Anthropic Messages URL (`POST`, model in the body). */
export function anthropicMessagesUrl(host: string): string {
  return new URL(ANTHROPIC_MESSAGES_PATH, host).toString();
}

/** Unity Gateway Anthropic provider base URL (model service in the body). */
export function unityGatewayAnthropicBaseUrl(host: string): string {
  return urlBuilder(host)!.withPathReplace(UNITY_GATEWAY_ANTHROPIC_BASE_PATH).toString();
}

/** Workspace Anthropic provider base URL used by AI SDK providers. */
export function anthropicBaseUrl(host: string): string {
  return urlBuilder(host)!.withPathReplace(ANTHROPIC_BASE_PATH).toString();
}

/** Workspace-native Gemini `generateContent` URL for an endpoint or model service. */
export function geminiGenerateContentUrl(host: string, modelId: string): string {
  return new URL(
    `${GEMINI_BASE_PATH}/models/${encodeURIComponent(modelId)}:generateContent`,
    host,
  ).toString();
}

/**
 * Pick the Databricks Responses upstream for an endpoint id: OpenAI-family
 * models use `/serving-endpoints/responses`; everything else uses the
 * cross-provider `/serving-endpoints/open-responses`.
 */
export function responsesUpstreamUrl(host: string, endpoint: string): string {
  return isOpenAiFamily(endpoint) ? responsesUrl(host) : openResponsesUrl(host);
}

/** GPT / Codex / o-series style endpoint names that speak OpenAI Responses. */
function isOpenAiFamily(endpoint: string): boolean {
  const n = endpoint.toLowerCase();
  return (
    n.includes("gpt") ||
    n.includes("codex") ||
    /(^|[^a-z])o[1-9]([^a-z]|$)/.test(n) ||
    n.includes("openai")
  );
}

/**
 * Minimal structural shape {@link authHeaders} needs. Declared narrowly rather
 * than as a full `WorkspaceClientLike` so a caller holding its own
 * `@databricks/sdk-experimental` `WorkspaceClient` satisfies it regardless of
 * which SDK version resolved in its tree.
 */
export interface AuthenticatingClientLike {
  authenticate?(headers: Headers): Promise<void>;
  config?: { authenticate(headers: Headers): Promise<void> };
}

/**
 * Mint auth headers for one upstream request as a plain object, ready to spread
 * into a `fetch` init. Call it per request: the SDK refreshes the underlying
 * token when needed, so a long-lived process never has to track expiry itself.
 */
export async function authHeaders(
  client: AuthenticatingClientLike,
): Promise<Record<string, string>> {
  const headers = new Headers();
  if (client.authenticate) {
    await client.authenticate(headers);
  } else if (client.config) {
    await client.config.authenticate(headers);
  } else {
    throw new TypeError("Workspace client does not expose authentication");
  }
  const out: Record<string, string> = {};
  headers.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

/** Parse a model response Retry-After value (seconds or HTTP date) as a delay. */
export function retryAfterHeaderMs(value: string | null, now = Date.now()): number | undefined {
  const normalized = value?.trim();
  if (!normalized) return undefined;
  const seconds = Number(normalized);
  if (Number.isFinite(seconds)) {
    return seconds >= 0 && Number.isFinite(seconds * 1_000) ? seconds * 1_000 : undefined;
  }
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - now) : undefined;
}
