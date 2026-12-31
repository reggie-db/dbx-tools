/**
 * Browser-safe client for model discovery and AI Decide session state.
 *
 * @module
 */

import type { z } from "zod";

import {
  AI_DECIDE_AGENT_QUERY,
  AI_DECIDE_MESSAGES_QUERY,
  AI_DECIDE_RECORD_VIEW_QUERY,
  AiDecideDecisionRecordSchema,
  AiDecideDecisionSummarySchema,
  AiDecideSessionRecordSchema,
  AiDecideSessionSummarySchema,
  AiDecideUpgradeInputSchema,
  AiDecideUpgradeSchema,
  type AiDecideDecisionRecord,
  type AiDecideDecisionSummary,
  type AiDecideSessionRecord,
  type AiDecideSessionSummary,
  type AiDecideUpgrade,
  type AiDecideUpgradeInput,
} from "./ai-decide.ts";
import {
  GatewayErrorResponseSchema,
  ModelListResponseSchema,
  type GatewayErrorResponse,
  type ModelListResponse,
} from "./models.ts";
import {
  aiDecideDecisionPath,
  aiDecideSessionPath,
  aiDecideUpgradePath,
  MODEL_GATEWAY_ROUTES,
} from "./routes.ts";

/** Construction options for {@link createModelGatewayClient}. */
export interface ModelGatewayClientOptions {
  /** Gateway base URL. Defaults to the active browser origin. */
  readonly baseUrl?: string | URL;
  /** Headers sent with every request, such as the gateway bearer token. */
  readonly headers?: Readonly<Record<string, string>>;
  /** Injectable fetch implementation for tests or custom browser transports. */
  readonly fetch?: (
    ...args: Parameters<typeof globalThis.fetch>
  ) => ReturnType<typeof globalThis.fetch>;
}

/** Options for one model-list request. */
export interface ListModelsOptions {
  readonly search?: string;
  readonly codex?: boolean;
  /** Include the direct dbx-model-catalog record for each matched model. */
  readonly catalog?: boolean;
  readonly signal?: AbortSignal;
}

/** Browser-safe model-gateway client. */
export interface ModelGatewayClient {
  listModels(options?: ListModelsOptions): Promise<ModelListResponse>;
  /** Read one AI Decide decision record, including what AI Decide was shown. */
  /** One full decision record; chat content is omitted unless `options.messages` is true. */
  aiDecideDecision(
    decisionId: string,
    signal?: AbortSignal,
    options?: AiDecideRecordOptions,
  ): Promise<AiDecideDecisionRecord>;
  /** One decision reduced to its display-safe summary; prompt text never leaves the gateway. */
  aiDecideDecisionSummary(
    decisionId: string,
    signal?: AbortSignal,
  ): Promise<AiDecideDecisionSummary>;
  /** Read sticky routing, the upgrade floor and recent decisions for one session. */
  /** A session's full routing state; chat content is omitted unless `options.messages` is true. */
  aiDecideSession(
    sessionId: string,
    signal?: AbortSignal,
    options?: AiDecideRecordOptions & AiDecideAgentOptions,
  ): Promise<AiDecideSessionRecord>;
  /** A session's routing state with every decision reduced to its display-safe summary. */
  aiDecideSessionSummary(
    sessionId: string,
    signal?: AbortSignal,
    options?: AiDecideAgentOptions,
  ): Promise<AiDecideSessionSummary>;
  /** Ask for a stronger model on the session's next routed request. */
  requestAiDecideUpgrade(
    sessionId: string,
    input: AiDecideUpgradeInput,
    signal?: AbortSignal,
    options?: AiDecideAgentOptions,
  ): Promise<AiDecideUpgrade>;
}

/** HTTP error returned by the model gateway. */
export class ModelGatewayClientError extends Error {
  constructor(
    readonly status: number,
    readonly response?: GatewayErrorResponse,
  ) {
    super(errorMessage(status, response));
    this.name = "ModelGatewayClientError";
  }
}

/** Options for full AI Decide record reads. */
export interface AiDecideRecordOptions {
  /** Include the chat content AI Decide was shown. Defaults to false. */
  readonly messages?: boolean;
}

/** Selects one subagent's routing records; omit to address the session itself. */
export interface AiDecideAgentOptions {
  readonly agent?: string;
}

function sessionSearch(
  options: (AiDecideRecordOptions & AiDecideAgentOptions) | undefined,
  search: URLSearchParams = messagesSearch(options) ?? new URLSearchParams(),
): URLSearchParams {
  if (options?.agent) search.set(AI_DECIDE_AGENT_QUERY, options.agent);
  return search;
}

function messagesSearch(options: AiDecideRecordOptions | undefined): URLSearchParams | undefined {
  return options?.messages
    ? new URLSearchParams({ [AI_DECIDE_MESSAGES_QUERY]: "true" })
    : undefined;
}

/** Create a browser-safe, schema-validating model-gateway client. */
export function createModelGatewayClient(
  options: ModelGatewayClientOptions = {},
): ModelGatewayClient {
  const fetcher = options.fetch ?? globalThis.fetch;
  const request = async <T extends z.ZodType>(
    schema: T,
    path: string,
    init: RequestInit = {},
    search?: URLSearchParams,
  ): Promise<z.output<T>> => {
    const url = gatewayUrl(options.baseUrl, path);
    search?.forEach((value, name) => url.searchParams.set(name, value));
    const response = await fetcher(url, {
      ...init,
      headers: { ...options.headers, ...(init.headers as Record<string, string> | undefined) },
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const error = GatewayErrorResponseSchema.safeParse(payload);
      throw new ModelGatewayClientError(response.status, error.success ? error.data : undefined);
    }
    return schema.parse(payload);
  };
  return {
    listModels(query: ListModelsOptions = {}) {
      const search = new URLSearchParams();
      if (query.search?.trim()) search.set("search", query.search.trim());
      if (query.catalog === true) search.set("catalog", "true");
      return request(
        ModelListResponseSchema,
        MODEL_GATEWAY_ROUTES.models,
        {
          ...(query.codex ? { headers: { Originator: "codex" } } : {}),
          ...(query.signal ? { signal: query.signal } : {}),
        },
        search,
      );
    },
    aiDecideDecision(decisionId, signal, options) {
      return request(
        AiDecideDecisionRecordSchema,
        aiDecideDecisionPath(decisionId),
        { ...(signal ? { signal } : {}) },
        messagesSearch(options),
      );
    },
    aiDecideDecisionSummary(decisionId, signal) {
      return request(
        AiDecideDecisionSummarySchema,
        aiDecideDecisionPath(decisionId),
        { ...(signal ? { signal } : {}) },
        new URLSearchParams({ [AI_DECIDE_RECORD_VIEW_QUERY]: "summary" }),
      );
    },
    aiDecideSession(sessionId, signal, options) {
      return request(
        AiDecideSessionRecordSchema,
        aiDecideSessionPath(sessionId),
        { ...(signal ? { signal } : {}) },
        sessionSearch(options),
      );
    },
    aiDecideSessionSummary(sessionId, signal, options) {
      return request(
        AiDecideSessionSummarySchema,
        aiDecideSessionPath(sessionId),
        { ...(signal ? { signal } : {}) },
        sessionSearch(options, new URLSearchParams({ [AI_DECIDE_RECORD_VIEW_QUERY]: "summary" })),
      );
    },
    requestAiDecideUpgrade(sessionId, input, signal, options) {
      return request(
        AiDecideUpgradeSchema,
        aiDecideUpgradePath(sessionId),
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(AiDecideUpgradeInputSchema.parse(input)),
          ...(signal ? { signal } : {}),
        },
        sessionSearch(options, new URLSearchParams()),
      );
    },
  };
}

function gatewayUrl(baseUrl: string | URL | undefined, path: string): URL {
  if (baseUrl !== undefined) {
    const base = new URL(baseUrl.toString());
    return new URL(path.slice(1), base.href.endsWith("/") ? base : `${base.href}/`);
  }
  const location = (globalThis as { location?: { href: string } }).location;
  if (!location) {
    throw new Error("Model gateway baseUrl is required outside a browser");
  }
  return new URL(path, location.href);
}

function errorMessage(status: number, response: GatewayErrorResponse | undefined): string {
  if (!response) return `Model gateway returned HTTP ${status}`;
  return "error" in response ? response.error.message : `Model gateway returned HTTP ${status}`;
}
