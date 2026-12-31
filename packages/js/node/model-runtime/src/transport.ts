/**
 * Authenticated streaming transport for direct Databricks gateway routes.
 *
 * @module
 */

import { readResponseWithSizeLimit } from "@ai-sdk/provider-utils";
import { fetchWorkspace, workspace, type WorkspaceFetchClient } from "@dbx-tools/auth-fetch";
import {
  promptCacheEndpoint,
  repairResponsesResponseStream,
  repairServingResponse,
  withPromptCache,
} from "@dbx-tools/model-transport";
import { log, toError } from "@dbx-tools/shared-core";
import { stripUnsupportedChatFields } from "@dbx-tools/shared-model";
import { upstreamUrl, type GatewayRoute } from "@dbx-tools/shared-model-gateway";

import { gatewayModelTokenLimits } from "./models.ts";

const logger = log.logger("model-runtime/transport");
const ERROR_PREVIEW_BYTES = 8 * 1024;

const BLOCKED_REQUEST_HEADERS = new Set([
  "accept-encoding",
  "authorization",
  "connection",
  "content-length",
  "cookie",
  "host",
  "proxy-authorization",
  "transfer-encoding",
  "x-api-key",
]);

const BLOCKED_RESPONSE_HEADERS = new Set([
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "set-cookie",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
]);

/** Inputs for one direct Databricks protocol request. */
export interface DatabricksTransportRequest {
  readonly route: GatewayRoute;
  readonly body: Readonly<Record<string, unknown>>;
  readonly headers: Headers;
  readonly signal: AbortSignal;
  readonly client?: WorkspaceFetchClient;
  /** Per-conversation prompt-cache key; see `withPromptCache`. */
  readonly promptCacheKey?: string;
}

/** Execute a direct route with SDK-owned authentication and an unbuffered response body. */
export async function fetchDatabricks(request: DatabricksTransportRequest): Promise<Response> {
  const client = request.client;
  if (!client) throw new TypeError("Databricks transport requires an explicit workspace client");
  const host = await workspace.workspaceHost(client);
  const headers = new Headers({ "content-type": "application/json" });
  request.headers.forEach((value, name) => {
    const normalized = name.toLowerCase();
    if (!BLOCKED_REQUEST_HEADERS.has(normalized) && !normalized.startsWith("x-forwarded-")) {
      headers.set(name, value);
    }
  });
  const url = upstreamUrl(host, request.route);
  const startedAt = Date.now();
  const body = JSON.stringify(
    withPromptCache(
      promptCacheEndpoint(url),
      withOutputLimit(request.route, directDatabricksRequestBody(request.route, request.body)),
      request.promptCacheKey,
    ),
  );
  logger.debug("sending upstream request", {
    model: request.route.upstreamModel,
    path: new URL(url).pathname,
    stream: request.body.stream === true,
    upstreamProtocol: request.route.upstreamProtocol,
  });
  try {
    const response = await fetchWorkspace(client, url, {
      method: "POST",
      headers,
      body,
      signal: request.signal,
    });
    const details = {
      elapsedMs: Date.now() - startedAt,
      model: request.route.upstreamModel,
      requestId:
        response.headers.get("x-request-id") ?? response.headers.get("x-databricks-request-id"),
      status: response.status,
      upstreamProtocol: request.route.upstreamProtocol,
    };
    if (response.ok) {
      logger.debug("received upstream response", details);
    } else {
      logger.warn("upstream response failed", details);
      void logUpstreamFailureBody(response.clone(), url, details);
    }
    return response;
  } catch (error) {
    logger.error("upstream fetch failed", {
      elapsedMs: Date.now() - startedAt,
      error: toError(error),
      model: request.route.upstreamModel,
      upstreamProtocol: request.route.upstreamProtocol,
    });
    throw error;
  }
}

/** Remove client compatibility fields rejected by direct Databricks protocols. */
export function directDatabricksRequestBody(
  route: Pick<GatewayRoute, "upstreamProtocol" | "upstreamModel">,
  body: Readonly<Record<string, unknown>>,
): Record<string, unknown> {
  const sanitized: Record<string, unknown> = { ...body, model: route.upstreamModel };
  if (route.upstreamProtocol === "databricks-chat") {
    stripUnsupportedChatFields(sanitized);
  } else {
    delete sanitized.parallel_tool_calls;
  }
  return sanitized;
}

/**
 * Send the model's documented output limit when a Unified Responses request sets
 * none. Unity Gateway otherwise truncates Claude at 8,192 output tokens.
 */
function withOutputLimit(
  route: GatewayRoute,
  body: Record<string, unknown>,
): Record<string, unknown> {
  if (route.upstreamProtocol !== "databricks-unified-responses") return body;
  if (body.max_output_tokens !== undefined) return body;
  const output = gatewayModelTokenLimits(route.target).output;
  return output === undefined ? body : { ...body, max_output_tokens: output };
}

/** Copy only response headers that belong to the public model protocol. */
export function gatewayResponseHeaders(upstream: Headers): Headers {
  const headers = new Headers();
  upstream.forEach((value, name) => {
    if (!BLOCKED_RESPONSE_HEADERS.has(name.toLowerCase())) headers.set(name, value);
  });
  return headers;
}

/** Repair direct protocol streams for strict OpenAI-compatible clients. */
export async function repairDatabricksResponse(
  route: Pick<GatewayRoute, "upstreamProtocol"> & Partial<Pick<GatewayRoute, "upstreamModel">>,
  response: Response,
): Promise<Response> {
  if (route.upstreamProtocol === "databricks-chat") return repairServingResponse(response);
  if (
    ![
      "databricks-responses",
      "databricks-open-responses",
      "databricks-ai-gateway-codex",
      "databricks-unified-responses",
    ].includes(route.upstreamProtocol) ||
    !response.body ||
    !response.headers.get("content-type")?.includes("text/event-stream")
  ) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  const upstreamRequestId =
    response.headers.get("x-request-id") ?? response.headers.get("x-databricks-request-id");
  const repaired = repairResponsesResponseStream(response.body, {
    onAwaitingTerminal: ({ lastOutputItemType, idleMs }) =>
      logger.warn("responses stream finished output without a terminal event", {
        model: route.upstreamModel,
        upstreamProtocol: route.upstreamProtocol,
        requestId: upstreamRequestId,
        lastOutputItemType,
        idleMs,
      }),
  });
  return new Response(repaired, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function logUpstreamFailureBody(
  response: ReturnType<Response["clone"]>,
  url: string,
  details: Record<string, unknown>,
): Promise<void> {
  try {
    const body = await readResponseWithSizeLimit({
      response: new Response(response.body, response),
      url,
      maxBytes: ERROR_PREVIEW_BYTES,
    });
    logger.warn("upstream error body", {
      ...details,
      preview: new TextDecoder().decode(body),
      truncated: false,
    });
  } catch (error) {
    logger.debug("could not read upstream error body", {
      ...details,
      error: toError(error),
    });
  }
}
