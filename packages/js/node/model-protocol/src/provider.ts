/**
 * Vercel AI SDK language-model providers for Databricks Model Serving.
 *
 * @module
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenResponses } from "@ai-sdk/open-responses";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { invoke } from "@dbx-tools/model";
import { parseRecord, trimToNull } from "@dbx-tools/shared-core";
import {
  type LanguageModelMiddleware,
  wrapLanguageModel,
} from "ai";
import {
  repairAnthropicResponseStream,
  rewriteServingRequest,
  repairResponsesResponseStream,
  rewriteServingResponseBody,
  rewriteServingResponseStream,
} from "./serving-wire.ts";

/** Databricks inference protocol exposed through a Vercel AI SDK provider. */
export type DatabricksLanguageModelProtocol = "chat" | "responses" | "anthropic";

/** ProviderV4 language-model instance returned by the Databricks factories. */
export type DatabricksLanguageModel = ReturnType<ReturnType<typeof createOpenResponses>>;

/** Inputs required to construct one request-scoped Databricks language model. */
export interface DatabricksLanguageModelOptions {
  /** Resolved Databricks serving endpoint id. */
  modelId: string;
  /** Native protocol used to invoke the endpoint. */
  protocol: DatabricksLanguageModelProtocol;
  /** Databricks workspace host. */
  host: string;
  /** Fresh request-scoped Databricks authentication headers. */
  headers: Readonly<Record<string, string>>;
  /** Provider-options namespace. Defaults to `openai` or `anthropic`. */
  providerName?: string;
  /** Fetch implementation used by the provider. */
  fetch?: typeof globalThis.fetch;
}

/** Build a Vercel AI SDK model for one Databricks serving endpoint. */
export function createDatabricksLanguageModel(
  options: DatabricksLanguageModelOptions,
): DatabricksLanguageModel {
  const headers = { ...options.headers };
  let model: DatabricksLanguageModel;
  switch (options.protocol) {
    case "responses":
      model = createOpenResponses({
        name: options.providerName ?? "openai",
        url: invoke.responsesUrl(options.host),
        headers,
        fetch: createDatabricksResponsesFetch(options.fetch),
      })(options.modelId);
      break;
    case "anthropic":
      model = createAnthropic({
        name: options.providerName ?? "anthropic",
        baseURL: invoke.anthropicBaseUrl(options.host),
        authToken: bearerToken(headers),
        headers,
        fetch: createDatabricksAnthropicFetch(options.fetch),
      })(options.modelId);
      break;
    case "chat":
      model = createOpenAICompatible({
        name: options.providerName ?? "openai",
        baseURL: invoke.servingEndpointsUrl(options.host),
        headers,
        supportsStructuredOutputs: true,
        fetch: createDatabricksServingFetch(options.fetch, options.host, options.modelId),
      }).chatModel(options.modelId);
      break;
    default: {
      const protocol: never = options.protocol;
      throw new Error(`Unsupported Databricks model protocol: ${protocol}`);
    }
  }
  return wrapLanguageModel({ model, middleware: emptyToolInputMiddleware });
}

const emptyToolInputMiddleware: LanguageModelMiddleware = {
  specificationVersion: "v4",
  async wrapStream({ doStream }) {
    const result = await doStream();
    type StreamPart = Awaited<ReturnType<typeof doStream>>["stream"] extends ReadableStream<
      infer Part
    >
      ? Part
      : never;
    const input = new Map<string, boolean>();
    return {
      ...result,
      stream: result.stream.pipeThrough(
        new TransformStream<StreamPart, StreamPart>({
          transform(part, controller) {
            if (part.type === "tool-input-start") {
              input.set(part.id, false);
              controller.enqueue(part);
              return;
            }
            if (part.type === "tool-input-delta") {
              if (part.delta === "") return;
              input.set(part.id, true);
              controller.enqueue(part);
              return;
            }
            if (part.type === "tool-input-end") {
              if (input.get(part.id) === false) {
                controller.enqueue({ type: "tool-input-delta", id: part.id, delta: "{}" });
              }
              input.delete(part.id);
            }
            if (part.type === "tool-call" && part.input.trim() === "") {
              controller.enqueue({ ...part, input: "{}" });
              return;
            }
            controller.enqueue(part);
          },
        }),
      ),
    };
  },
};

/** Build a provider-local fetch that materializes empty Anthropic tool arguments. */
export function createDatabricksAnthropicFetch(
  fetcher: typeof globalThis.fetch = globalThis.fetch.bind(globalThis),
): typeof globalThis.fetch {
  return (async (input, init) => {
    const response = await fetcher(input, init);
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/event-stream") || !response.body) return response;
    return rebuildServingResponse(response, repairAnthropicResponseStream(response.body));
  }) as typeof globalThis.fetch;
}

/** Build a provider-local fetch that repairs completed Responses streams. */
export function createDatabricksResponsesFetch(
  fetcher: typeof globalThis.fetch = globalThis.fetch.bind(globalThis),
): typeof globalThis.fetch {
  return (async (input, init) => {
    const response = await fetcher(input, init);
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/event-stream") || !response.body) return response;
    return rebuildServingResponse(response, repairResponsesResponseStream(response.body));
  }) as typeof globalThis.fetch;
}

/**
 * Build a provider-local fetch that normalizes Databricks Chat Completions
 * requests and responses without patching `globalThis.fetch`.
 */
export function createDatabricksServingFetch(
  fetcher: typeof globalThis.fetch = globalThis.fetch.bind(globalThis),
  host?: string,
  modelId?: string,
): typeof globalThis.fetch {
  return (async (input, init) => {
    const rewritten = await rewriteServingRequest(input, init, modelId);
    const routed = routeServingChatRequest(rewritten, host, modelId);
    const response = await fetcher(routed.input, routed.init);
    return repairServingResponse(response);
  }) as typeof globalThis.fetch;
}

function routeServingChatRequest(
  request: Awaited<ReturnType<typeof rewriteServingRequest>>,
  host: string | undefined,
  configuredModelId: string | undefined,
): Pick<Awaited<ReturnType<typeof rewriteServingRequest>>, "input" | "init"> {
  if (!host) return request;
  const current = new Request(request.input, request.init);
  if (!current.url.endsWith(`/${invoke.CHAT_COMPLETIONS_PATH}`)) return request;
  const model = trimToNull(parseRecord(request.body)?.model) ?? trimToNull(configuredModelId);
  if (!model) return request;
  const headers = new Headers(current.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  return {
    input: new Request(invoke.invocationsUrl(host, model), {
      method: current.method,
      headers,
      body: request.body,
      signal: current.signal,
    }),
    init: undefined,
  };
}

/** Normalize Databricks Chat Completions responses to the public OpenAI-compatible wire shape. */
export async function repairServingResponse(response: Response): Promise<Response> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("text/event-stream") && response.body) {
    return rebuildServingResponse(response, rewriteServingResponseStream(response.body));
  }
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  const rewritten = rewriteServingResponseBody(body);
  if (rewritten === body) return response;
  return rebuildServingResponse(response, rewritten);
}

function rebuildServingResponse(
  response: Response,
  body: string | ReadableStream<Uint8Array>,
): Response {
  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function bearerToken(headers: Readonly<Record<string, string>>): string {
  const authorization = headers.authorization ?? headers.Authorization;
  const [scheme, token] = authorization?.split(/\s+/, 2) ?? [];
  if (scheme?.toLowerCase() !== "bearer" || !token) {
    throw new Error("Databricks authentication did not produce a bearer token");
  }
  return token;
}
