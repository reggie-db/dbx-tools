/** Bounded, consumption-driven token observation; never tee or drain a response for telemetry. */
import {
  ModelGatewayTokenUsageSchema,
  type ClientProtocol,
  type ModelGatewayTokenUsage,
  type ModelGatewayUsageReport,
} from "@dbx-tools/shared-model-gateway";
import { createParser } from "eventsource-parser";
import { z } from "zod";
import type { GatewayTranslationObservation } from "./translation.ts";

/** Maximum copied JSON bytes or buffered SSE event characters. */
export const USAGE_OBSERVATION_LIMIT = 1024 * 1024;

const count = ModelGatewayTokenUsageSchema.shape.inputTokens;
const WireUsageSchema = z
  .object({
    input_tokens: count.describe("Responses or Anthropic input tokens."),
    output_tokens: count.describe("Responses or Anthropic output tokens."),
    prompt_tokens: count.describe("Chat or embeddings input tokens."),
    completion_tokens: count.describe("Chat output tokens."),
    total_tokens: count.describe("Provider-reported total tokens."),
    cache_read_input_tokens: count.describe("Anthropic cached input read tokens."),
    cache_creation_input_tokens: count.describe("Anthropic cached input write tokens."),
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
  message: UsageContainerSchema.optional().describe("Anthropic message-start metadata."),
  response: UsageContainerSchema.optional().describe("Responses terminal response metadata."),
  error: z.unknown().optional().describe("Upstream in-band error indicator, never published."),
  choices: z
    .array(
      z
        .object({
          finish_reason: z.string().nullish().describe("Chat terminal reason."),
        })
        .strip(),
    )
    .optional()
    .describe("Chat completion markers without content."),
})
  .strip()
  .describe("Minimal upstream response envelope used only for token observation.");

/** Observe bytes only as the caller reads them, preserving backpressure, errors, and cancellation. */
export function observeGatewayUsage(
  response: Response,
  protocol: ClientProtocol,
  signal: AbortSignal,
  publish: (report: ModelGatewayUsageReport) => void,
  translation?: GatewayTranslationObservation,
): Response {
  let usage: ModelGatewayTokenUsage = {};
  let anthropicInput: z.infer<typeof WireUsageSchema> = {};
  let reason: ModelGatewayUsageReport["reason"] = response.ok ? undefined : "body-error";
  let ended = false;
  let terminal = false;
  let parsing = true;
  let jsonBytes = 0;
  let json: string[] = [];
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

  const readFrame = (text: string): void => {
    if (text === "[DONE]") {
      terminal = true;
      return;
    }
    try {
      const parsed = WireFrameSchema.safeParse(JSON.parse(text));
      if (!parsed.success) {
        reason ??= "invalid-usage";
        return;
      }
      const frame = parsed.data;
      readUsage(frame.usage);
      if (frame.type === "message_start") readUsage(frame.message?.usage);
      if (frame.type?.startsWith("response.")) readUsage(frame.response?.usage);
      if (frame.error || frame.type === "error" || frame.type === "response.failed") {
        reason = "body-error";
      } else if (frame.type === "response.incomplete") {
        reason ??= "incomplete-stream";
      }
      if (
        frame.type === "response.completed" ||
        frame.type === "message_stop" ||
        frame.choices?.some((choice) => choice.finish_reason != null)
      ) {
        terminal = true;
      }
    } catch {
      reason ??= "invalid-usage";
    }
  };

  const parser =
    !translation && streaming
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
    if (ended || translation || !parsing) return;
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
    if (failure) reason = failure;
    if (translation) {
      reason ??= translation.failure;
      const reported = translation.usage;
      if (reported) {
        const parsed = ModelGatewayTokenUsageSchema.safeParse({
          ...(reported.inputTokens !== undefined ? { inputTokens: reported.inputTokens } : {}),
          ...(reported.outputTokens !== undefined ? { outputTokens: reported.outputTokens } : {}),
          ...(reported.totalTokens !== undefined ? { totalTokens: reported.totalTokens } : {}),
        });
        if (parsed.success) usage = parsed.data;
        else reason ??= "invalid-usage";
      }
    } else if (!failure && parsing) {
      if (parser) parser.feed(decoder.decode());
      else if (jsonBytes > 0) readFrame(json.join("") + decoder.decode());
    }
    json = [];
    parser?.reset();
    if (streaming && !translation && !terminal) reason ??= "incomplete-stream";
    const hasUsage = Object.values(usage).some((value) => value !== undefined);
    if (
      usage.totalTokens === undefined &&
      usage.inputTokens !== undefined &&
      usage.outputTokens !== undefined
    ) {
      usage.totalTokens = usage.inputTokens + usage.outputTokens;
    }
    const validated = ModelGatewayTokenUsageSchema.safeParse(usage);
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
