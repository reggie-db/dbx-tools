/**
 * Vercel AI SDK fallback translation between external gateway protocols.
 *
 * @module
 */

import { getExecutionContext, type WorkspaceClient } from "@databricks/appkit";
import { invoke, policy, type ModelTranslationObservation } from "@dbx-tools/model";
import {
  decodeGatewayRequest,
  encodeGatewayResponse,
  encodeGatewayStream,
  namespacedToolNames,
  restoreNamespacedResponse,
  createDatabricksLanguageModel,
  type DatabricksLanguageModelOptions,
  type DatabricksLanguageModelProtocol,
} from "@dbx-tools/model-protocol";
import { isRecord, log, toError } from "@dbx-tools/shared-core";
import type { GatewayRoute } from "@dbx-tools/shared-model-gateway";
import { streamText, type LanguageModel, type ToolSet } from "ai";

import { gatewayModelTokenLimits } from "./models.ts";

const logger = log.logger("appkit/model-gateway/translation");

/** Translate one request through a provider-owned AI SDK model. */
export async function translateGatewayRequest(
  route: GatewayRoute,
  body: Readonly<Record<string, unknown>>,
  signal: AbortSignal,
  options: {
    readonly client?: WorkspaceClient;
    readonly fetch?: DatabricksLanguageModelOptions["fetch"];
    /** Per-conversation prompt-cache key, re-applied to the translated upstream body. */
    readonly promptCacheKey?: string;
    readonly observation?: ModelTranslationObservation;
  } = {},
): Promise<Response> {
  const decoded = decodeGatewayRequest(route.clientProtocol, body);
  // Namespace members reach the model as flat functions; their calls go back namespaced.
  const names = route.clientProtocol === "openai-responses" ? namespacedToolNames(body) : undefined;
  const restore = (response: Response) =>
    names ? restoreNamespacedResponse(response, names) : Promise.resolve(response);
  const messages = decoded.messages;
  logger.debug("decoded request", {
    clientProtocol: route.clientProtocol,
    messageCount: messages.length,
    model: route.target.id,
    stream: body.stream === true,
    toolCount: Object.keys(decoded.tools).length,
  });
  const { model, protocol } = await translationModel(
    route,
    options.client,
    options.fetch,
    options.promptCacheKey,
  );
  const providerOptions = translationReasoning(route, protocol, decoded.reasoningEffort);
  const result = streamText({
    model,
    messages: [...messages],
    allowSystemInMessages: true,
    ...(Object.keys(decoded.tools).length > 0
      ? {
          tools: decoded.tools,
          ...(decoded.toolChoice ? { toolChoice: decoded.toolChoice } : {}),
          ...(decoded.activeTools ? { activeTools: [...decoded.activeTools] } : {}),
        }
      : {}),
    ...(decoded.maxOutputTokens !== undefined ? { maxOutputTokens: decoded.maxOutputTokens } : {}),
    ...(decoded.temperature !== undefined ? { temperature: decoded.temperature } : {}),
    ...(decoded.topP !== undefined ? { topP: decoded.topP } : {}),
    ...(providerOptions ? { providerOptions } : {}),
    maxRetries: 0,
    abortSignal: signal,
    onError: ({ error }) => {
      if (options.observation) options.observation.failure = "body-error";
      logger.error("stream failed", {
        error: toError(error),
        model: route.target.id,
      });
    },
    onAbort: () => {
      if (options.observation) options.observation.failure = "aborted";
      logger.debug("translation aborted", { model: route.target.id });
    },
    onFinish: ({ finishReason, usage }) => {
      if (options.observation) {
        options.observation.usage = usage;
        options.observation.finishReason = finishReason;
        if (finishReason === "error") options.observation.failure = "body-error";
      }
      logger.debug("translation finished", {
        finishReason,
        inputTokens: usage.inputTokens,
        model: route.target.id,
        outputTokens: usage.outputTokens,
      });
    },
  });

  if (body.stream === true) {
    const prepared = await prepareGatewayStream(
      result.stream as AsyncIterable<import("ai").TextStreamPart<ToolSet>>,
    );
    if ("error" in prepared) return translationErrorResponse(prepared.error);
    logger.debug("returning translated stream", {
      clientProtocol: route.clientProtocol,
      model: route.target.id,
    });
    return restore(
      new Response(encodeGatewayStream(route.clientProtocol, route.target.id, prepared.stream), {
        headers: {
          "cache-control": "no-cache",
          "content-type": "text/event-stream",
          "x-accel-buffering": "no",
        },
      }),
    );
  }

  const [text, toolCalls, usage, finishReason] = await Promise.all([
    result.text,
    result.toolCalls,
    result.usage,
    result.finishReason,
  ]);
  logger.debug("returning translated response", {
    clientProtocol: route.clientProtocol,
    finishReason,
    inputTokens: usage.inputTokens,
    model: route.target.id,
    outputTokens: usage.outputTokens,
    toolCallCount: toolCalls.length,
  });
  return restore(
    Response.json(
      encodeGatewayResponse(route.clientProtocol, route.target.id, {
        text,
        toolCalls: toolCalls as import("ai").TypedToolCall<ToolSet>[],
        usage,
        finishReason,
      }),
    ),
  );
}

async function prepareGatewayStream(
  source: AsyncIterable<import("ai").TextStreamPart<ToolSet>>,
): Promise<
  | { readonly stream: AsyncIterable<import("ai").TextStreamPart<ToolSet>> }
  | { readonly error: unknown }
> {
  const iterator = source[Symbol.asyncIterator]();
  const buffered: import("ai").TextStreamPart<ToolSet>[] = [];
  while (true) {
    const next = await iterator.next();
    if (next.done) return { stream: replayGatewayStream(buffered, iterator) };
    buffered.push(next.value);
    if (next.value.type === "error") {
      await iterator.return?.();
      return { error: next.value.error };
    }
    if (!isGatewayStreamPreamble(next.value.type)) {
      return { stream: replayGatewayStream(buffered, iterator) };
    }
  }
}

async function* replayGatewayStream(
  buffered: readonly import("ai").TextStreamPart<ToolSet>[],
  iterator: AsyncIterator<import("ai").TextStreamPart<ToolSet>>,
): AsyncGenerator<import("ai").TextStreamPart<ToolSet>> {
  yield* buffered;
  while (true) {
    const next = await iterator.next();
    if (next.done) return;
    yield next.value;
  }
}

function isGatewayStreamPreamble(type: import("ai").TextStreamPart<ToolSet>["type"]): boolean {
  return (
    type === "start" ||
    type === "start-step" ||
    type === "finish-step" ||
    type === "text-start" ||
    type === "text-end" ||
    type === "reasoning-start" ||
    type === "reasoning-end" ||
    type === "raw"
  );
}

function translationErrorResponse(error: unknown): Response {
  const details = isRecord(error) ? error : {};
  const statusCode = details.statusCode;
  const status =
    typeof statusCode === "number" &&
    Number.isInteger(statusCode) &&
    statusCode >= 400 &&
    statusCode <= 599
      ? statusCode
      : 502;
  const responseBody = typeof details.responseBody === "string" ? details.responseBody : undefined;
  const headers = new Headers();
  if (isRecord(details.responseHeaders)) {
    for (const [name, value] of Object.entries(details.responseHeaders)) {
      if (typeof value === "string") headers.set(name, value);
    }
  }
  if (!headers.has("content-type")) headers.set("content-type", "application/json");
  return new Response(
    responseBody ??
      JSON.stringify({ error: { type: "api_error", message: toError(error).message } }),
    { status, headers },
  );
}

async function translationModel(
  route: GatewayRoute,
  client: WorkspaceClient = getExecutionContext().client,
  fetcher?: DatabricksLanguageModelOptions["fetch"],
  promptCacheKey?: string,
): Promise<{ readonly model: LanguageModel; readonly protocol: DatabricksLanguageModelProtocol }> {
  const host = await client.getHost();
  const headers = await invoke.authHeaders(client);
  // A client that sets no output limit gets the documented one, not an endpoint default.
  const maxOutputTokens = gatewayModelTokenLimits(route.target).output;
  const shared = {
    ...(fetcher ? { fetch: fetcher } : {}),
    ...(maxOutputTokens !== undefined ? { maxOutputTokens } : {}),
    ...(promptCacheKey ? { promptCacheKey } : {}),
  };
  const gateway = policy.unityGatewayRoute(route.target.endpoint);
  if (gateway && gateway.protocol !== "embeddings") {
    logger.debug("selected translation provider", {
      model: route.target.id,
      protocol: `unity-gateway-${gateway.protocol}`,
    });
    return {
      model: createDatabricksLanguageModel({
        modelId: gateway.service,
        protocol: gateway.protocol,
        unityGateway: true,
        host,
        headers,
        ...shared,
      }),
      protocol: gateway.protocol,
    };
  }
  const protocol = translationProtocol(route);
  logger.debug("selected translation provider", { model: route.target.id, protocol });
  return {
    model: createDatabricksLanguageModel({
      modelId: route.target.id,
      protocol,
      host,
      headers,
      ...shared,
    }),
    protocol,
  };
}

type StreamProviderOptions = NonNullable<Parameters<typeof streamText>[0]["providerOptions"]>;

const ANTHROPIC_EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"]);

/**
 * Reasoning in the upstream provider's own options. Responses take the effort
 * as is. Anthropic Messages take adaptive thinking plus the effort when the
 * model documents adaptive control; other Claude controls need a token budget
 * the client did not send, so they get none.
 */
function translationReasoning(
  route: GatewayRoute,
  protocol: DatabricksLanguageModelProtocol,
  effort: string | undefined,
): StreamProviderOptions | undefined {
  if (effort === undefined) return undefined;
  if (protocol === "responses") return { openai: { reasoningEffort: effort } };
  if (protocol !== "anthropic" || effort === "none") return undefined;
  if (policy.reasoningControl(route.target.endpoint) !== "adaptive") return undefined;
  return {
    anthropic: {
      thinking: { type: "adaptive" },
      ...(ANTHROPIC_EFFORTS.has(effort) ? { effort } : {}),
    },
  };
}

function translationProtocol(route: GatewayRoute): DatabricksLanguageModelProtocol {
  if (route.target.capabilities.responses) return "responses";
  if (route.target.capabilities.anthropic) return "anthropic";
  return "chat";
}
