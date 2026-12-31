/**
 * Mastra-specific glue over the generic `@dbx-tools/model` toolkit.
 *
 * The live `/serving-endpoints` catalog access, fuzzy name
 * resolution, and group/fallback selection all live in
 * `@dbx-tools/model`; this module only adds what is specific to the
 * Mastra plugin: pulling a per-request model override off an HTTP
 * request (header / query / body) and projecting the plugin config
 * onto the knobs `buildModel` and the `/models` route share.
 *
 * @module
 */

import type { CatalogModelRecord } from "@dbx-tools/dbx-model-catalog/browser";
import { DEFAULT_MODEL_CACHE_TTL_MS, DEFAULT_FUZZY_THRESHOLD } from "@dbx-tools/model";
import { firstNonEmpty } from "@dbx-tools/shared-core";
import {
  MODEL_OVERRIDE_HEADER,
  MODEL_OVERRIDE_QUERY,
  MODEL_OVERRIDE_BODY_FIELDS,
} from "@dbx-tools/shared-mastra";
import { type AiDecideObservation, type ResolvedModelSelection } from "@dbx-tools/shared-model";

import type { MastraPluginConfig } from "./config.ts";

/**
 * `RequestContext` key under which {@link MastraServer} stores the
 * per-request model override (header / query / body). `model.ts`
 * reads it before falling back to the agent / plugin default.
 */
export const MASTRA_MODEL_OVERRIDE_KEY = "mastra__model_override";

/** RequestContext key carrying the reasoning effort selected by ai_decide. */
export const MASTRA_AI_DECIDE_REASONING_EFFORT_KEY = "mastra__ai_decide_reasoning_effort";

/** RequestContext key carrying the endpoint selected for the active agent step. */
export const MASTRA_RESOLVED_MODEL_KEY = "mastra__resolved_model";

/** RequestContext key carrying the raw request body used to build AI Decide context. */
export const MASTRA_MODEL_ROUTING_INPUT_KEY = "mastra__model_routing_input";

/** RequestContext key naming the conversation a delegated agent routes for. */
export const MASTRA_AI_DECIDE_SESSION_KEY = "mastra__ai_decide_session";

/** RequestContext key that changes when the run reserved a stronger model. */
export const MASTRA_AI_DECIDE_UPGRADE_KEY = "mastra__ai_decide_upgrade";

/** Conversation AI Decide keeps a model for, and the delegated run within it. */
export interface MastraRoutingSession {
  readonly key: string;
  readonly agent?: string;
}

/** RequestContext key carrying model selection metadata for caller-facing usage events. */
export const MASTRA_MODEL_ROUTE_KEY = "mastra__model_route";

/** In-process model selection metadata retained until the Mastra turn finishes. */
export interface MastraModelRoute {
  /** Requested model or virtual route before concrete resolution, when configured. */
  requestedModel?: string;
  /** Concrete serving endpoint selected for the turn. */
  model: string;
  /** Policy branch that selected the concrete endpoint. */
  selection: "ai-decide" | ResolvedModelSelection["source"];
  /** Catalog record resolved during asynchronous workspace discovery. */
  catalog?: CatalogModelRecord;
  /** Full ai_decide decision when that virtual model selected the endpoint. */
  aiDecide?: AiDecideObservation;
}

/**
 * Minimal Express-ish request shape used by {@link extractModelOverride}.
 * Keeps this module independent of `express` so the helper can be
 * reused from non-Express adapters.
 */
export interface ModelOverrideRequest {
  headers?: Record<string, string | string[] | undefined>;
  query?: Record<string, unknown> | undefined;
  body?: unknown;
}

/**
 * Pull a model override out of a single HTTP request, checking
 * sources in priority order:
 *
 *   1. `X-Mastra-Model` header
 *   2. `?model=` query string parameter
 *   3. Body field (`model` or `modelId`, in that order)
 *
 * Returns `null` when nothing is set, so callers can wrap with
 * `if (override) ...` without juggling empty strings. Body inspection
 * is lenient - any plain object with one of the configured keys
 * counts, mirroring how AI SDK chat clients pass arbitrary metadata
 * alongside `messages`.
 */
export function extractModelOverride(req: ModelOverrideRequest): string | null {
  const headers = req.headers;
  if (headers) {
    const headerVal = firstNonEmpty(
      headers[MODEL_OVERRIDE_HEADER] ?? headers[MODEL_OVERRIDE_HEADER.toLowerCase()],
    );
    if (headerVal) return headerVal;
  }
  if (req.query) {
    const queryVal = firstNonEmpty(req.query[MODEL_OVERRIDE_QUERY]);
    if (queryVal) return queryVal;
  }
  if (req.body && typeof req.body === "object") {
    const record = req.body as Record<string, unknown>;
    for (const field of MODEL_OVERRIDE_BODY_FIELDS) {
      const bodyVal = firstNonEmpty(record[field]);
      if (bodyVal) return bodyVal;
    }
  }
  return null;
}

/**
 * Read the fuzzy-resolution config knobs off the plugin config with
 * `@dbx-tools/model` defaults applied. Kept here so `buildModel` and
 * the `/models` route agree on what "enabled" means.
 *
 * `fallbacks` is the priority-ordered list `resolveModel` walks first
 * when nothing explicit is set; defaults to an empty list so the
 * generic resolver falls through to the live catalogue and its own
 * `FALLBACK_MODEL_IDS` floor.
 */
export function resolveServingConfig(config: MastraPluginConfig): {
  ttlMs: number;
  threshold: number;
  fuzzy: boolean;
  allowOverride: boolean;
  fallbacks: readonly string[];
} {
  return {
    ttlMs: config.modelCacheTtlMs ?? DEFAULT_MODEL_CACHE_TTL_MS,
    threshold: config.modelFuzzyThreshold ?? DEFAULT_FUZZY_THRESHOLD,
    fuzzy: config.modelFuzzyMatch !== false,
    allowOverride: config.modelOverride !== false,
    fallbacks: config.defaultModelFallbacks ?? [],
  };
}
