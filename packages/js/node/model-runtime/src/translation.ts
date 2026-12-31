/**
 * AI SDK translation for a model that does not speak the client's protocol:
 * decode the request, call the model in its own protocol, encode the reply.
 *
 * @module
 */

import { workspace, type WorkspaceFetchClient } from "@dbx-tools/auth-fetch";
import { policy, adaptiveThinkingFor, type ModelTranslationObservation } from "@dbx-tools/model";
import {
  collectGeneration,
  createDatabricksLanguageModel,
  decodeGatewayRequest,
  encodeGatewayResponse,
  encodeGatewayStream,
  gatewayFailure,
  generationEvents,
  startGeneration,
  type DatabricksLanguageModel,
  type DatabricksLanguageModelOptions,
  type DatabricksLanguageModelProtocol,
  type DecodedGatewayRequest,
  type GatewayResponseFormat,
  type GenerationEvent,
} from "@dbx-tools/model-transport";
import { log } from "@dbx-tools/shared-core";
import type { ClientProtocol } from "@dbx-tools/shared-model";
import { gatewayErrorResponse, type GatewayRoute } from "@dbx-tools/shared-model-gateway";
import {
  APICallError,
  defaultSettingsMiddleware,
  experimental_streamTextLowMemory as streamText,
  wrapLanguageModel,
  type TextStreamPart,
  type ToolSet,
} from "ai";

import { gatewayModelTokenLimits } from "./models.ts";
import { isProfileUnavailableError } from "./profile-fallback.ts";

const logger = log.logger("model-runtime/translation");

/** Client, transport and provider settings shared by translated and native model calls. */
export interface TranslationOptions extends Pick<
  DatabricksLanguageModelOptions,
  "fetch" | "promptCacheKey" | "providerName"
> {
  /** Identity of the call. Required for in-process routing. */
  readonly client?: WorkspaceFetchClient;
  /** Receives the usage and the outcome the AI SDK reports. */
  readonly observation?: ModelTranslationObservation;
}

/**
 * Answer one request through a model that is called in another protocol.
 *
 * A failed call becomes an error response, except where nothing reached the
 * model: a credential or connection failure is thrown, so the caller can try
 * another profile. An aborted request throws the signal's reason.
 */
export async function translateGatewayRequest(
  route: GatewayRoute,
  body: Readonly<Record<string, unknown>>,
  signal: AbortSignal,
  options: TranslationOptions = {},
): Promise<Response> {
  const client = options.client;
  if (!client) throw new TypeError("Gateway translation requires an explicit workspace client");
  const { clientProtocol } = route;
  const { id } = route.target;
  const { observation } = options;
  const decoded = decodeGatewayRequest(clientProtocol, body);
  const { model, protocol } = await createGatewayLanguageModel(route.target, {
    ...options,
    client,
  });
  logger.debug("translating request", {
    clientProtocol,
    messageCount: decoded.messages.length,
    model: id,
    stream: body.stream === true,
    toolCount: Object.keys(decoded.tools).length,
    upstreamProtocol: protocol,
  });
  const result = streamText({
    model: withResponseFormat(model, decoded.responseFormat),
    messages: [...decoded.messages],
    allowSystemInMessages: true,
    tools: decoded.tools,
    toolChoice: decoded.toolChoice,
    activeTools: decoded.activeTools,
    maxOutputTokens: decoded.maxOutputTokens,
    stopSequences: decoded.stopSequences,
    temperature: decoded.temperature,
    topP: decoded.topP,
    providerOptions: providerOptions(route, protocol, decoded),
    maxRetries: 0,
    abortSignal: signal,
    // Send file URLs on as they are. The gateway must not fetch what a client names.
    experimental_download: async (files) => files.map(() => null),
    // The stream reports the failure too, and that is where it is handled.
    onError: () => undefined,
    onWarning: ({ warnings }) => logger.debug("translation warnings", { model: id, warnings }),
    // Also called for a failed generation, which has usage but no finish event.
    onEnd: ({ usage }) => {
      if (observation) observation.usage = usage;
    },
  });
  const events = observedGeneration(result.stream, id, signal, observation);
  try {
    if (body.stream === true) {
      return new Response(
        encodeGatewayStream(clientProtocol, id, await startGeneration(events), decoded),
        {
          headers: {
            "cache-control": "no-cache",
            "content-type": "text/event-stream",
            "x-accel-buffering": "no",
          },
        },
      );
    }
    return Response.json(
      encodeGatewayResponse(clientProtocol, id, await collectGeneration(events), decoded),
    );
  } catch (error) {
    signal.throwIfAborted();
    const answered = APICallError.isInstance(error) && error.statusCode !== undefined;
    if (!answered && isProfileUnavailableError(error)) throw error;
    return failureResponse(clientProtocol, error);
  }
}

/** The generation's events, noting on the way how it ended. */
async function* observedGeneration(
  source: AsyncIterable<TextStreamPart<ToolSet>>,
  model: string,
  signal: AbortSignal,
  observation: ModelTranslationObservation | undefined,
): AsyncGenerator<GenerationEvent, void, undefined> {
  for await (const event of generationEvents(source)) {
    if (event.type === "finish") {
      const { finishReason, usage } = event;
      if (observation) observation.finishReason = finishReason;
      logger.debug("translation finished", {
        finishReason,
        inputTokens: usage.inputTokens,
        model,
        outputTokens: usage.outputTokens,
      });
    } else if (event.type === "failure") {
      const { error } = event;
      if (observation) observation.failure = signal.aborted ? "aborted" : "body-error";
      if (signal.aborted) logger.debug("translation aborted", { model });
      else logger.error("translation failed", { error, model });
    }
    yield event;
  }
}

/**
 * The response for a failed call. An upstream error keeps its status, headers
 * and body, because failover reads `retry-after` and the values a model accepts
 * from them.
 */
function failureResponse(protocol: ClientProtocol, error: unknown): Response {
  const failure = gatewayFailure(error);
  const { status } = failure;
  const upstream =
    APICallError.isInstance(error) && error.statusCode === status ? error : undefined;
  const headers = new Headers(upstream?.responseHeaders);
  if (upstream?.responseBody) {
    if (!headers.has("content-type")) headers.set("content-type", "application/json");
    return new Response(upstream.responseBody, { status, headers });
  }
  headers.set("content-type", "application/json");
  return Response.json(gatewayErrorResponse(protocol, failure), { status, headers });
}

/** Construct one native model without a gateway wire-protocol conversion. */
export async function createGatewayLanguageModel(
  target: GatewayRoute["target"],
  {
    client,
    fetch,
    promptCacheKey,
    providerName,
  }: TranslationOptions & { readonly client: WorkspaceFetchClient },
): Promise<{
  readonly model: DatabricksLanguageModel;
  readonly protocol: DatabricksLanguageModelProtocol;
}> {
  const gateway = policy.unityGatewayRoute(target.endpoint);
  const gatewayProtocol = gateway?.protocol === "embeddings" ? undefined : gateway?.protocol;
  const protocol = gatewayProtocol ?? policy.preferredServingApi(target.endpoint ?? target.id);
  const model = createDatabricksLanguageModel({
    modelId: gateway && gatewayProtocol ? gateway.service : target.id,
    protocol,
    unityGateway: gatewayProtocol !== undefined,
    host: await workspace.workspaceHost(client),
    headers: Object.fromEntries((await workspace.workspaceHeaders(client)).entries()),
    fetch,
    providerName,
    limits: {
      ...(target.endpoint?.catalog?.capabilities.forced_tool_choice === false
        ? { forcedToolChoice: false }
        : {}),
      ...(policy.reasoningControl(target.endpoint) === "adaptive"
        ? { adaptiveThinkingOnly: true }
        : {}),
    },
    // A client that sets no output limit gets the documented one, not an endpoint default.
    maxOutputTokens: gatewayModelTokenLimits(target).output,
    promptCacheKey,
  });
  return { model, protocol };
}

/** `model` asked for the client's structured output, which `streamText` has no plain option for. */
function withResponseFormat(
  model: DatabricksLanguageModel,
  format: GatewayResponseFormat | undefined,
): DatabricksLanguageModel {
  if (!format) return model;
  const { type, schema, name, description } = format;
  return wrapLanguageModel({
    model,
    middleware: defaultSettingsMiddleware({
      settings: { responseFormat: { type, schema, name, description } },
    }),
  });
}

const ANTHROPIC_EFFORTS = new Set(["low", "medium", "high", "xhigh", "max"]);

/**
 * Settings without a shared AI SDK option, in the provider's own options.
 *
 * Anthropic Messages take adaptive thinking plus the effort when the model
 * documents adaptive control. Other Claude controls need a token budget the
 * client did not send, so they get none.
 */
function providerOptions(
  { target }: GatewayRoute,
  protocol: DatabricksLanguageModelProtocol,
  {
    reasoningEffort: effort,
    thinkingDisplay,
    parallelToolCalls,
    responseFormat,
  }: DecodedGatewayRequest,
): NonNullable<Parameters<typeof streamText>[0]["providerOptions"]> {
  if (protocol === "anthropic") {
    const thinking = adaptiveThinkingFor(
      target.id,
      policy.reasoningControl(target.endpoint),
      effort,
      thinkingDisplay,
    );
    return {
      anthropic: {
        // Without a display, Claude streams no thinking text, and a long turn looks frozen.
        ...(thinking ? { thinking } : {}),
        ...(thinking && effort && ANTHROPIC_EFFORTS.has(effort) ? { effort } : {}),
        ...(parallelToolCalls === false ? { disableParallelToolUse: true } : {}),
      },
    };
  }
  return {
    openai: {
      ...(effort !== undefined ? { reasoningEffort: effort } : {}),
      // The provider asks for strict decoding unless told otherwise.
      ...(protocol === "chat" && responseFormat
        ? { strictJsonSchema: responseFormat.strict ?? false }
        : {}),
    },
  };
}
