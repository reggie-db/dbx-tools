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
  APICallError,
  defaultSettingsMiddleware,
  type ImageModel,
  type LanguageModelMiddleware,
  wrapLanguageModel,
} from "ai";
import { z } from "zod";

import { promptCacheFetch } from "./prompt-cache.ts";
import {
  repairAnthropicResponseStream,
  rewriteServingRequest,
  repairResponsesResponseStream,
  rewriteServingResponseBody,
  rewriteServingResponseStream,
} from "./serving-wire.ts";
import { thinkingBindingFetch } from "./_thinking-binding.ts";
import { modelLimitsMiddleware, type DatabricksModelLimits } from "./model-limits.ts";

/** Databricks inference protocol exposed through a Vercel AI SDK provider. */
export type DatabricksLanguageModelProtocol = "chat" | "responses" | "anthropic";

/** ProviderV4 language-model instance returned by the Databricks factories. */
export type DatabricksLanguageModel = ReturnType<ReturnType<typeof createOpenResponses>>;

/** ProviderV4 image-model instance returned by the Databricks factory. */
export type DatabricksImageModel = Extract<ImageModel, { readonly specificationVersion: "v4" }>;

/** Inputs required to construct one request-scoped Databricks language model. */
export interface DatabricksLanguageModelOptions {
  /** Resolved Databricks serving endpoint or Unity Gateway model-service id. */
  modelId: string;
  /** Native protocol used to invoke the endpoint. */
  protocol: DatabricksLanguageModelProtocol;
  /** Databricks workspace host. */
  host: string;
  /** Fresh request-scoped Databricks authentication headers. */
  headers: Readonly<Record<string, string>>;
  /**
   * Send requests to Unity Gateway (`/ai-gateway/mlflow/v1` or
   * `/ai-gateway/anthropic/v1`) with `modelId` as the model service, for models
   * that have no serving endpoint.
   */
  unityGateway?: boolean;
  /** Provider-options namespace. Defaults to `openai` or `anthropic`. */
  providerName?: string;
  /** Fetch implementation used by the provider. */
  fetch?: (
    ...arguments_: Parameters<NonNullable<Parameters<typeof createOpenResponses>[0]["fetch"]>>
  ) => ReturnType<NonNullable<Parameters<typeof createOpenResponses>[0]["fetch"]>>;
  /**
   * Output limit for calls that set none, normally the model's documented
   * catalog limit. Without it an endpoint applies its own default; Unity Gateway
   * Unified Responses truncates Claude at 8,192 tokens.
   */
  maxOutputTokens?: number;
  /**
   * Stable per-conversation key, such as a session or thread id, sent as each
   * endpoint's prompt-cache signal (see `withPromptCache`). Anthropic requests
   * cache without it.
   */
  promptCacheKey?: string;
  /**
   * Documented model limits, normally from the model's catalog record; see
   * {@link modelLimitsMiddleware}.
   */
  limits?: DatabricksModelLimits;
}

/** Inputs required to construct one request-scoped Databricks image model. */
export type DatabricksImageModelOptions = Omit<
  DatabricksLanguageModelOptions,
  "protocol" | "maxOutputTokens" | "promptCacheKey" | "unityGateway" | "limits"
>;

const GeminiInlineDataSchema = z
  .object({
    mimeType: z.string().describe("IANA media type of the generated image."),
    data: z.string().describe("Base64-encoded generated image bytes."),
  })
  .strict()
  .describe("Gemini inline image data.");

const GeminiGenerateContentResponseSchema = z
  .object({
    candidates: z
      .array(
        z
          .object({
            content: z
              .object({
                parts: z
                  .array(
                    z
                      .object({
                        text: z.string().optional().describe("Optional generated text."),
                        inlineData:
                          GeminiInlineDataSchema.optional().describe("Generated image data."),
                      })
                      .passthrough()
                      .describe("One Gemini response content part."),
                  )
                  .describe("Generated text and image parts."),
              })
              .passthrough()
              .describe("Generated candidate content."),
          })
          .passthrough()
          .describe("One Gemini generation candidate."),
      )
      .default([])
      .describe("Generated candidates."),
    usageMetadata: z
      .object({
        promptTokenCount: z.number().optional().describe("Input token count."),
        candidatesTokenCount: z.number().optional().describe("Output token count."),
        totalTokenCount: z.number().optional().describe("Total token count."),
      })
      .passthrough()
      .optional()
      .describe("Optional Gemini token usage."),
  })
  .passthrough()
  .describe("Gemini generateContent response carrying generated images.");

const GeminiGenerateContentRequestSchema = z
  .object({
    contents: z
      .array(
        z
          .object({
            role: z.literal("user").describe("Prompt author role."),
            parts: z
              .array(
                z
                  .union([
                    z
                      .object({ text: z.string().describe("Image-generation instruction.") })
                      .strict(),
                    z
                      .object({
                        inlineData: GeminiInlineDataSchema.describe("Reference image data."),
                      })
                      .strict(),
                  ])
                  .describe("Text or inline reference image."),
              )
              .describe("Prompt text and reference images."),
          })
          .strict()
          .describe("One user prompt."),
      )
      .describe("Gemini conversation contents."),
    generationConfig: z
      .object({
        responseModalities: z
          .tuple([z.literal("TEXT"), z.literal("IMAGE")])
          .describe("Requested Gemini response modalities."),
        imageConfig: z
          .object({
            aspectRatio: z.string().describe("Requested generated-image aspect ratio."),
          })
          .strict()
          .describe("Generated-image dimensions."),
      })
      .strict()
      .describe("Gemini generation controls."),
  })
  .strict()
  .describe("Gemini native image-generation request.");

/** Build a Vercel AI SDK image model over Databricks' native Gemini API. */
export function createDatabricksImageModel(
  options: DatabricksImageModelOptions,
): DatabricksImageModel {
  const fetcher = options.fetch ?? globalThis.fetch.bind(globalThis);
  const provider = `${options.providerName ?? "databricks"}.image`;
  return {
    specificationVersion: "v4",
    provider,
    modelId: options.modelId,
    maxImagesPerCall: 1,
    supportsFileInputs: true,
    supportsMaskInputs: false,
    async doGenerate({ prompt, files, mask, aspectRatio, size, seed, headers, abortSignal }) {
      const warnings: Awaited<ReturnType<DatabricksImageModel["doGenerate"]>>["warnings"] = [];
      if (mask) warnings.push({ type: "unsupported", feature: "mask" });
      if (seed !== undefined) warnings.push({ type: "unsupported", feature: "seed" });
      const resolvedAspectRatio = aspectRatio ?? aspectRatioFromSize(size) ?? "1:1";
      const referenceParts = await Promise.all(
        (files ?? []).map(async (file) => ({
          inlineData: await imageFileData(file, fetcher, abortSignal),
        })),
      );
      const body = GeminiGenerateContentRequestSchema.parse({
        contents: [
          {
            role: "user",
            parts: [...(prompt ? [{ text: prompt }] : []), ...referenceParts],
          },
        ],
        generationConfig: {
          responseModalities: ["TEXT", "IMAGE"],
          imageConfig: { aspectRatio: resolvedAspectRatio },
        },
      });
      const startedAt = new Date();
      const url = invoke.geminiGenerateContentUrl(options.host, options.modelId);
      const response = await fetcher(url, {
        method: "POST",
        headers: imageRequestHeaders(options.headers, headers),
        body: JSON.stringify(body),
        signal: abortSignal,
      });
      if (!response.ok) {
        const responseBody = await response.text();
        const detail = responseBody.trim().slice(0, 1_000);
        const responseHeaders = Object.fromEntries(response.headers.entries());
        delete responseHeaders["set-cookie"];
        // The provider's own error type, so retries and cooldowns can classify it.
        throw new APICallError({
          message: `Databricks image generation failed with ${response.status}${detail ? `: ${detail}` : ""}`,
          url,
          requestBodyValues: body,
          statusCode: response.status,
          responseHeaders,
          responseBody,
        });
      }
      const parsed = GeminiGenerateContentResponseSchema.parse(await response.json());
      const images = parsed.candidates.flatMap(({ content }) =>
        content.parts.flatMap((part) => (part.inlineData ? [part.inlineData.data] : [])),
      );
      return {
        images,
        isRetryable: images.length === 0,
        warnings,
        response: {
          timestamp: startedAt,
          modelId: options.modelId,
          headers: Object.fromEntries(response.headers.entries()),
        },
        ...(parsed.usageMetadata
          ? {
              usage: {
                inputTokens: parsed.usageMetadata.promptTokenCount,
                outputTokens: parsed.usageMetadata.candidatesTokenCount,
                totalTokens: parsed.usageMetadata.totalTokenCount,
              },
            }
          : {}),
      };
    },
  };
}

function imageRequestHeaders(
  base: Readonly<Record<string, string>>,
  overrides: Record<string, string | undefined> | undefined,
): Headers {
  const headers = new Headers(base);
  for (const [name, value] of Object.entries(overrides ?? {})) {
    if (value !== undefined) headers.set(name, value);
  }
  headers.set("content-type", "application/json");
  return headers;
}

function aspectRatioFromSize(
  size: `${number}x${number}` | undefined,
): `${number}:${number}` | undefined {
  if (!size) return undefined;
  const [width, height] = size.split("x").map(Number);
  if (!width || !height) return undefined;
  const divisor = greatestCommonDivisor(width, height);
  return `${width / divisor}:${height / divisor}`;
}

function greatestCommonDivisor(left: number, right: number): number {
  let a = left;
  let b = right;
  while (b !== 0) [a, b] = [b, a % b];
  return a;
}

async function imageFileData(
  file: NonNullable<Parameters<DatabricksImageModel["doGenerate"]>[0]["files"]>[number],
  fetcher: NonNullable<DatabricksImageModelOptions["fetch"]>,
  signal: AbortSignal | undefined,
): Promise<z.infer<typeof GeminiInlineDataSchema>> {
  if (file.type === "file") {
    return {
      mimeType: file.mediaType,
      data: typeof file.data === "string" ? file.data : Buffer.from(file.data).toString("base64"),
    };
  }
  const response = await fetcher(file.url, { signal });
  if (!response.ok) throw new Error(`Could not read image reference: ${response.status}`);
  return {
    mimeType: response.headers.get("content-type")?.split(";", 1)[0] ?? "image/png",
    data: Buffer.from(await response.arrayBuffer()).toString("base64"),
  };
}

/** Build a Vercel AI SDK model for one Databricks serving endpoint. */
export function createDatabricksLanguageModel(
  options: DatabricksLanguageModelOptions,
): DatabricksLanguageModel {
  const headers = { ...options.headers };
  // Innermost, so the cache signal lands on the final body after translation.
  const fetcher = promptCacheFetch(options.fetch ?? globalThis.fetch, options.promptCacheKey);
  let model: DatabricksLanguageModel;
  switch (options.protocol) {
    case "responses":
      model = createOpenResponses({
        name: options.providerName ?? "openai",
        url: options.unityGateway
          ? invoke.unifiedResponsesUrl(options.host)
          : invoke.responsesUrl(options.host),
        headers,
        fetch: createDatabricksResponsesFetch(fetcher),
      })(options.modelId);
      break;
    case "anthropic":
      model = createAnthropic({
        name: options.providerName ?? "anthropic",
        baseURL: options.unityGateway
          ? invoke.unityGatewayAnthropicBaseUrl(options.host)
          : invoke.anthropicBaseUrl(options.host),
        authToken: bearerToken(headers),
        headers,
        fetch: createDatabricksAnthropicFetch(thinkingBindingFetch(fetcher)),
      })(options.modelId);
      break;
    case "chat":
      model = createOpenAICompatible({
        name: options.providerName ?? "openai",
        baseURL: options.unityGateway
          ? invoke.unifiedResponsesBaseUrl(options.host)
          : invoke.servingEndpointsUrl(options.host),
        headers,
        supportsStructuredOutputs: true,
        // Preserve multipart tool content rather than JSON-stringifying images.
        // Models with a native protocol (for example Claude) should use it;
        // their Chat compatibility endpoints may not support tool images.
        supportsMultiPartToolContent: true,
        fetch: createDatabricksServingFetch(fetcher, options.host, options.modelId),
      }).chatModel(options.modelId);
      break;
    default: {
      const protocol: never = options.protocol;
      throw new Error(`Unsupported Databricks model protocol: ${protocol}`);
    }
  }
  return wrapLanguageModel({
    model,
    middleware: [
      emptyToolInputMiddleware,
      ...(options.limits
        ? [
            modelLimitsMiddleware(options.limits, [
              ...new Set([options.providerName ?? "anthropic", "anthropic"]),
            ]),
          ]
        : []),
      ...(options.maxOutputTokens !== undefined
        ? [defaultSettingsMiddleware({ settings: { maxOutputTokens: options.maxOutputTokens } })]
        : []),
    ],
  });
}

const emptyToolInputMiddleware: LanguageModelMiddleware = {
  specificationVersion: "v4",
  async wrapStream({ doStream }) {
    const result = await doStream();
    type StreamPart =
      Awaited<ReturnType<typeof doStream>>["stream"] extends ReadableStream<infer Part>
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
  fetcher: NonNullable<DatabricksLanguageModelOptions["fetch"]> = globalThis.fetch,
): typeof globalThis.fetch {
  return new Proxy(globalThis.fetch, {
    apply: async (_target, _receiver, [input, init]: Parameters<typeof globalThis.fetch>) => {
      const response = await fetcher(input, init);
      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("text/event-stream") || !response.body) return response;
      return rebuildServingResponse(response, repairAnthropicResponseStream(response.body));
    },
  });
}

/** Build a provider-local fetch that repairs completed Responses streams. */
export function createDatabricksResponsesFetch(
  fetcher: NonNullable<DatabricksLanguageModelOptions["fetch"]> = globalThis.fetch,
): typeof globalThis.fetch {
  return new Proxy(globalThis.fetch, {
    apply: async (_target, _receiver, [input, init]: Parameters<typeof globalThis.fetch>) => {
      const response = await fetcher(input, init);
      const contentType = response.headers.get("content-type") ?? "";
      if (!contentType.includes("text/event-stream") || !response.body) return response;
      return rebuildServingResponse(response, repairResponsesResponseStream(response.body));
    },
  });
}

/**
 * Build a provider-local fetch that normalizes Databricks Chat Completions
 * requests and responses without patching `globalThis.fetch`.
 */
export function createDatabricksServingFetch(
  fetcher: NonNullable<DatabricksLanguageModelOptions["fetch"]> = globalThis.fetch,
  host?: string,
  modelId?: string,
): typeof globalThis.fetch {
  return new Proxy(globalThis.fetch, {
    apply: async (_target, _receiver, [input, init]: Parameters<typeof globalThis.fetch>) => {
      const rewritten = await rewriteServingRequest(input, init, modelId);
      const routed = routeServingChatRequest(rewritten, host, modelId);
      const response = await fetcher(routed.input, routed.init);
      return repairServingResponse(response);
    },
  });
}

function routeServingChatRequest(
  request: Awaited<ReturnType<typeof rewriteServingRequest>>,
  host: string | undefined,
  configuredModelId: string | undefined,
): Pick<Awaited<ReturnType<typeof rewriteServingRequest>>, "input" | "init"> {
  if (!host) return request;
  const current =
    request.input instanceof Request
      ? new Request(request.input, request.init)
      : new Request(
          request.input instanceof URL ? request.input.href : request.input,
          request.init,
        );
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
