/** Bounded, consumption-driven output and usage observation. */
import { isRecord } from "@dbx-tools/shared-core";
import {
  ModelTokenUsageSchema,
  type ClientProtocol,
  type ModelTokenUsage,
  type ModelUsageReport,
  type ModelGenerationReport,
} from "@dbx-tools/shared-model";
import type { FinishReason, LanguageModelUsage } from "ai";
import { createParser } from "eventsource-parser";
import { z } from "zod";

/** Per-attempt SDK observations retained only while a subscribed request is active. */
export interface ModelTranslationObservation {
  usage?: LanguageModelUsage;
  finishReason?: FinishReason;
  failure?: Extract<ModelUsageReport["reason"], "body-error" | "aborted">;
}

/** Maximum copied JSON bytes or buffered SSE event characters. */
export const USAGE_OBSERVATION_LIMIT = 1024 * 1024;

const count = ModelTokenUsageSchema.shape.inputTokens;
const UsageDetailsSchema = z
  .object({
    cached_tokens: count,
    reasoning_tokens: count,
  })
  .strip();
const WireUsageSchema = z
  .object({
    input_tokens: count.describe("Responses or Anthropic input tokens."),
    output_tokens: count.describe("Responses or Anthropic output tokens."),
    prompt_tokens: count.describe("Chat or embeddings input tokens."),
    completion_tokens: count.describe("Chat output tokens."),
    total_tokens: count.describe("Provider-reported total tokens."),
    cache_read_input_tokens: count.describe("Anthropic cached input read tokens."),
    cache_creation_input_tokens: count.describe("Anthropic cached input write tokens."),
    input_tokens_details: UsageDetailsSchema.optional().describe("Responses cache-read details."),
    output_tokens_details: UsageDetailsSchema.optional().describe("Responses reasoning details."),
    prompt_tokens_details: UsageDetailsSchema.optional().describe("Chat cache-read details."),
    completion_tokens_details: UsageDetailsSchema.optional().describe("Chat reasoning details."),
  })
  .strip()
  .describe("Allowlisted upstream usage fields; unrelated provider metadata is discarded.");

const UsageContainerSchema = z
  .object({
    usage: z.unknown().optional().describe("Upstream usage to validate independently of content."),
  })
  .strip()
  .describe("Container carrying upstream token usage.");
const WireFrameSchema = UsageContainerSchema.extend({
  type: z.string().optional().describe("Upstream event type."),
  status: z.string().optional().describe("Upstream response state."),
  output: z.unknown().optional().describe("Buffered Responses output item kinds."),
  message: UsageContainerSchema.optional().describe("Anthropic message-start metadata."),
  response: UsageContainerSchema.extend({
    status: z.string().optional().describe("Responses terminal state."),
    incomplete_details: z
      .object({ reason: z.string().optional() })
      .strip()
      .nullish()
      .describe("Responses incomplete reason."),
    output: z
      .unknown()
      .optional()
      .describe("Output item kinds inspected only to classify completion."),
  })
    .optional()
    .describe("Responses terminal response metadata."),
  delta: z
    .unknown()
    .optional()
    .describe("Streamed output delta inspected only for presence and kind."),
  item: z.unknown().optional().describe("Responses output-item announcement."),
  content_block: z.unknown().optional().describe("Anthropic block announcement."),
  stop_reason: z.string().nullish().describe("Anthropic nonstreaming stop reason."),
  error: z.unknown().optional().describe("Upstream in-band error indicator, never published."),
  choices: z
    .array(
      z
        .object({
          finish_reason: z.string().nullish().describe("Chat terminal reason."),
          delta: z.unknown().optional().describe("Chat streamed output delta."),
        })
        .strip(),
    )
    .optional()
    .describe("Chat completion markers without content."),
})
  .strip()
  .describe(
    "Allowlisted upstream envelope inspected for sparse generation and token observations.",
  );

/** Observe bytes only as the caller reads them, preserving backpressure, errors, and cancellation. */
export function observeModelUsage(
  response: Response,
  protocol: ClientProtocol,
  signal: AbortSignal,
  publish: (report: ModelUsageReport) => void,
  translation?: ModelTranslationObservation,
  publishGeneration?: (report: ModelGenerationReport) => void,
): Response {
  let usage: ModelTokenUsage = {};
  let anthropicInput: z.infer<typeof WireUsageSchema> = {};
  let reason: ModelUsageReport["reason"] = response.ok ? undefined : "body-error";
  let ended = false;
  let terminal = false;
  let parsing = true;
  let jsonBytes = 0;
  let json: string[] = [];
  let firstOutput = false;
  let firstText = false;
  let generationFinished = false;
  let sawToolCall = false;
  const finishReasons = new Set<
    Extract<ModelGenerationReport, { type: "generation.finished" }>["finishReasons"][number]
  >();
  const streaming = response.headers.get("content-type")?.includes("text/event-stream") === true;
  const decoder = new TextDecoder();

  const readUsage = (value: unknown): void => {
    if (value === undefined || value === null) return;
    const parsed = WireUsageSchema.safeParse(value);
    if (!parsed.success) {
      reason ??= "invalid-usage";
      return;
    }
    const wire = parsed.data;
    if (wire.cache_read_input_tokens !== undefined) {
      usage.cacheReadTokens = wire.cache_read_input_tokens;
    }
    if (wire.cache_creation_input_tokens !== undefined) {
      usage.cacheWriteTokens = wire.cache_creation_input_tokens;
    }
    if (
      wire.input_tokens_details?.cached_tokens !== undefined ||
      wire.prompt_tokens_details?.cached_tokens !== undefined
    ) {
      usage.cacheReadTokens =
        wire.input_tokens_details?.cached_tokens ?? wire.prompt_tokens_details?.cached_tokens;
    }
    if (
      wire.output_tokens_details?.reasoning_tokens !== undefined ||
      wire.completion_tokens_details?.reasoning_tokens !== undefined
    ) {
      usage.reasoningTokens =
        wire.output_tokens_details?.reasoning_tokens ??
        wire.completion_tokens_details?.reasoning_tokens;
    }
    if (protocol === "anthropic-messages") {
      // Anthropic's input_tokens excludes cache reads/writes; SDK inputTokens includes them.
      anthropicInput = { ...anthropicInput, ...wire };
      if (anthropicInput.input_tokens !== undefined) {
        usage.inputTokens =
          anthropicInput.input_tokens +
          (anthropicInput.cache_read_input_tokens ?? 0) +
          (anthropicInput.cache_creation_input_tokens ?? 0);
      }
    } else if (wire.input_tokens !== undefined || wire.prompt_tokens !== undefined) {
      usage.inputTokens = wire.input_tokens ?? wire.prompt_tokens;
    }
    const output = wire.output_tokens ?? wire.completion_tokens;
    if (output !== undefined) usage.outputTokens = output;
    if (wire.total_tokens !== undefined) usage.totalTokens = wire.total_tokens;
  };

  const output = (
    kind: Extract<ModelGenerationReport, { type: "request.first-output" }>["kind"],
  ) => {
    if (!streaming || !response.ok) return;
    if (kind === "tool-call") sawToolCall = true;
    if (!firstOutput) {
      firstOutput = true;
      publishGeneration?.({ type: "request.first-output", kind });
    }
    if (kind === "text" && !firstText) {
      firstText = true;
      publishGeneration?.({ type: "request.first-text" });
    }
  };
  const inspectDelta = (value: unknown) => {
    if (!isRecord(value)) return;
    const delta = value;
    if (
      (typeof delta.text === "string" && delta.text.length > 0) ||
      (typeof delta.content === "string" && delta.content.length > 0) ||
      (typeof delta.refusal === "string" && delta.refusal.length > 0)
    ) {
      output("text");
    } else if (
      (typeof delta.thinking === "string" && delta.thinking.length > 0) ||
      (typeof delta.reasoning_content === "string" && delta.reasoning_content.length > 0)
    ) {
      output("reasoning");
    } else if (
      (typeof delta.partial_json === "string" && delta.partial_json.length > 0) ||
      (Array.isArray(delta.tool_calls) &&
        delta.tool_calls.some(
          (call) =>
            isRecord(call) &&
            isRecord(call.function) &&
            ((typeof call.function.name === "string" && call.function.name.length > 0) ||
              (typeof call.function.arguments === "string" && call.function.arguments.length > 0)),
        ))
    ) {
      output("tool-call");
    }
  };
  const addFinishReason = (reason: unknown) => {
    if (typeof reason !== "string" || !reason) return;
    finishReasons.add(
      reason === "stop" || reason === "end_turn"
        ? "stop"
        : reason === "length" || reason === "max_tokens" || reason === "max_output_tokens"
          ? "length"
          : reason === "tool_calls" ||
              reason === "tool-calls" ||
              reason === "tool_use" ||
              reason === "function_call"
            ? "tool-calls"
            : reason === "content_filter" || reason === "content-filter"
              ? "content-filter"
              : reason === "error" || reason === "failed"
                ? "error"
                : reason === "unknown"
                  ? "unknown"
                  : "other",
    );
  };
  const finished = () => {
    if (!response.ok || generationFinished || finishReasons.size === 0) return;
    generationFinished = true;
    publishGeneration?.({ type: "generation.finished", finishReasons: [...finishReasons] });
  };

  const readFrame = (text: string): void => {
    if (text === "[DONE]") {
      terminal = true;
      if (finishReasons.size === 0) finishReasons.add("unknown");
      finished();
      return;
    }
    try {
      const parsed = WireFrameSchema.safeParse(JSON.parse(text));
      if (!parsed.success) {
        reason ??= "invalid-usage";
        return;
      }
      const frame = parsed.data;
      if (!translation) {
        readUsage(frame.usage);
        if (frame.type === "message_start") readUsage(frame.message?.usage);
        if (frame.type?.startsWith("response.")) readUsage(frame.response?.usage);
      }
      addFinishReason(frame.stop_reason);
      if (frame.type === "message_delta" && isRecord(frame.delta)) {
        addFinishReason(frame.delta.stop_reason);
      }
      if (frame.type === "content_block_delta" || frame.type === "message_delta") {
        inspectDelta(frame.delta);
      }
      if (frame.type === "content_block_start" && isRecord(frame.content_block)) {
        if (
          frame.content_block.type === "tool_use" &&
          typeof frame.content_block.name === "string" &&
          frame.content_block.name.length > 0
        ) {
          output("tool-call");
        } else {
          inspectDelta(frame.content_block);
        }
      }
      if (
        (frame.type === "response.output_text.delta" || frame.type === "response.refusal.delta") &&
        typeof frame.delta === "string" &&
        frame.delta.length > 0
      ) {
        output("text");
      }
      if (
        frame.type?.includes("reasoning") &&
        frame.type.endsWith(".delta") &&
        typeof frame.delta === "string" &&
        frame.delta.length > 0
      ) {
        output("reasoning");
      }
      if (
        (frame.type === "response.function_call_arguments.delta" ||
          frame.type === "response.custom_tool_call_input.delta") &&
        typeof frame.delta === "string" &&
        frame.delta.length > 0
      ) {
        output("tool-call");
      }
      if (frame.type === "response.output_item.added" && isRecord(frame.item)) {
        const item = frame.item;
        if (
          (item.type === "function_call" || item.type === "custom_tool_call") &&
          typeof item.name === "string" &&
          item.name.length > 0
        ) {
          output("tool-call");
        }
      }
      for (const choice of frame.choices ?? []) {
        if (streaming) inspectDelta(choice.delta);
        addFinishReason(choice.finish_reason);
      }
      if (frame.type === "response.completed" || (!streaming && frame.status === "completed")) {
        const outputItems = frame.response?.output ?? frame.output;
        addFinishReason(
          sawToolCall ||
            (Array.isArray(outputItems) &&
              outputItems.some(
                (item) =>
                  isRecord(item) &&
                  (item.type === "function_call" || item.type === "custom_tool_call"),
              ))
            ? "tool_calls"
            : "stop",
        );
      }
      if (frame.type === "response.failed") addFinishReason("error");
      if (frame.type === "response.incomplete") {
        addFinishReason(frame.response?.incomplete_details?.reason ?? "unknown");
      }
      if (frame.error || frame.type === "error" || frame.type === "response.failed") {
        reason = "body-error";
      } else if (frame.type === "response.incomplete") {
        reason ??= "incomplete-stream";
      }
      if (
        frame.type === "response.completed" ||
        frame.type === "response.failed" ||
        frame.type === "response.incomplete" ||
        frame.type === "message_stop" ||
        frame.choices?.some((choice) => choice.finish_reason != null)
      ) {
        terminal = true;
      }
      if (frame.type === "error" || frame.error) {
        addFinishReason("error");
        terminal = true;
      }
      if (terminal && (frame.type !== undefined || !streaming)) {
        if (finishReasons.size === 0) finishReasons.add("unknown");
        finished();
      }
    } catch {
      reason ??= "invalid-usage";
    }
  };

  const parser = streaming
    ? createParser({
        maxBufferSize: USAGE_OBSERVATION_LIMIT,
        onEvent: ({ data }) => {
          if (data.length > USAGE_OBSERVATION_LIMIT) {
            parsing = false;
            reason = "observation-limit";
          } else if (parsing) {
            readFrame(data);
          }
        },
        onError: (error) => {
          if (error.type === "max-buffer-size-exceeded") {
            parsing = false;
            reason = "observation-limit";
          }
        },
      })
    : undefined;

  const observe = (chunk: Uint8Array): void => {
    if (ended || !parsing) return;
    if (parser) {
      parser.feed(decoder.decode(chunk, { stream: true }));
      if (!parsing) parser.reset();
    } else {
      jsonBytes += chunk.byteLength;
      if (jsonBytes > USAGE_OBSERVATION_LIMIT) {
        parsing = false;
        reason = "observation-limit";
        json = [];
      } else {
        json.push(decoder.decode(chunk, { stream: true }));
      }
    }
  };

  const finish = (failure?: "aborted" | "body-error"): void => {
    if (ended) return;
    ended = true;
    signal.removeEventListener("abort", abort);
    // Responses consumers can cancel the reader after the terminal frame instead of
    // draining to EOF. That does not invalidate the provider's final usage or failure.
    const closedAfterTerminal =
      failure === "aborted" && terminal && !translation && protocol === "openai-responses";
    if (failure && !closedAfterTerminal) reason = failure;
    if (translation) {
      reason ??= translation.failure;
      const reported = translation.usage;
      if (reported) {
        const parsed = ModelTokenUsageSchema.safeParse({
          ...(reported.inputTokens !== undefined ? { inputTokens: reported.inputTokens } : {}),
          ...(reported.outputTokens !== undefined ? { outputTokens: reported.outputTokens } : {}),
          ...(reported.totalTokens !== undefined ? { totalTokens: reported.totalTokens } : {}),
          ...(reported.inputTokenDetails.cacheReadTokens !== undefined
            ? { cacheReadTokens: reported.inputTokenDetails.cacheReadTokens }
            : {}),
          ...(reported.inputTokenDetails.cacheWriteTokens !== undefined
            ? { cacheWriteTokens: reported.inputTokenDetails.cacheWriteTokens }
            : {}),
          ...(reported.outputTokenDetails.reasoningTokens !== undefined
            ? { reasoningTokens: reported.outputTokenDetails.reasoningTokens }
            : {}),
        });
        if (parsed.success) usage = parsed.data;
        else reason ??= "invalid-usage";
      }
      addFinishReason(translation.finishReason);
    }
    if (!failure && parsing) {
      if (parser) parser.feed(decoder.decode());
      else if (jsonBytes > 0) readFrame(json.join("") + decoder.decode());
    }
    json = [];
    parser?.reset();
    if (streaming && !translation && !terminal) reason ??= "incomplete-stream";
    if (terminal && finishReasons.size === 0) finishReasons.add("unknown");
    if (!failure && (terminal || !streaming || translation?.finishReason)) finished();
    const hasUsage = Object.values(usage).some((value) => value !== undefined);
    if (
      usage.totalTokens === undefined &&
      usage.inputTokens !== undefined &&
      usage.outputTokens !== undefined
    ) {
      usage.totalTokens = usage.inputTokens + usage.outputTokens;
    }
    const validated = ModelTokenUsageSchema.safeParse(usage);
    if (!validated.success) {
      usage = {};
      reason = "invalid-usage";
    }
    const complete =
      usage.inputTokens !== undefined &&
      (protocol === "openai-embeddings"
        ? usage.totalTokens !== undefined
        : usage.outputTokens !== undefined);
    publish({
      usage,
      state:
        hasUsage && validated.success
          ? !reason && complete
            ? "complete"
            : "partial"
          : "unavailable",
      source: translation ? "ai-sdk" : "upstream",
      ...(!reason && complete ? {} : { reason: reason ?? "missing-usage" }),
    });
  };
  const abort = () => finish("aborted");
  if (!response.body) {
    finish(signal.aborted ? "aborted" : undefined);
    return response;
  }
  const reader = response.body.getReader();
  signal.addEventListener("abort", abort, { once: true });
  if (signal.aborted) abort();
  return new Response(
    new ReadableStream<Uint8Array>(
      {
        async pull(controller) {
          try {
            const next = await reader.read();
            if (next.done) {
              finish();
              reader.releaseLock();
              controller.close();
            } else {
              // Telemetry failures must not change the bytes, errors, or outcome of inference.
              try {
                observe(next.value);
              } catch {
                parsing = false;
                reason ??= "invalid-usage";
              }
              controller.enqueue(next.value);
            }
          } catch (error) {
            finish(signal.aborted ? "aborted" : "body-error");
            reader.releaseLock();
            controller.error(error);
          }
        },
        async cancel(value) {
          finish("aborted");
          try {
            await reader.cancel(value);
          } finally {
            reader.releaseLock();
          }
        },
      },
      { highWaterMark: 0 },
    ),
    {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    },
  );
}
