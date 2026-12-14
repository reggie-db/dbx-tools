/**
 * Deterministic OpenCode routing affinity rules.
 *
 * @module
 */

import { isDeepStrictEqual } from "node:util";
import { codeSelector } from "@dbx-tools/opencode-model-provider/api";
import { AiDecideObservationSchema, type AiDecideObjective } from "@dbx-tools/shared-model";
import type { SessionRetry } from "@opencode/plugin/promise/session";
import { z } from "zod";

import type { AiDecideRoutingMode } from "./config.ts";
import type { OpenCodeStoredMessage } from "./messages.ts";

/** Persisted real-model affinity for one actual OpenCode session. */
export const CodeAffinitySchema = z
  .object({
    selector: z.string().min(1).describe("Virtual selector that made the decision."),
    turn: z.string().min(1).describe("User-turn identity at the decision boundary."),
    model: z.string().min(1).describe("Registered provider/model reference selected."),
    reasoningEffort: AiDecideObservationSchema.shape.reasoningEffort,
    observation: AiDecideObservationSchema.optional().describe("Recorded routing decision."),
  })
  .strict()
  .describe("Stored OpenCode session affinity for a concrete model.");

export type CodeAffinity = z.infer<typeof CodeAffinitySchema>;

/** Metadata key used on durable native OpenCode session events. */
export const CODE_SELECTION_METADATA_KEY = "dbx-tools.ai-decide.selection";

/** Durable selection details available to native OpenCode clients. */
export const CodeSelectionSchema = z
  .object({
    kind: z.literal("ai-decide.model-selected").describe("Selection record discriminator."),
    text: z.string().min(1).describe("Human-readable selection summary for native clients."),
    selector: z
      .object({
        id: z.string().min(1).describe("Public OpenCode selector model identifier."),
        name: z.string().min(1).describe("Human-readable selector display name."),
        objective: z.string().min(1).describe("AI Decide optimization objective."),
      })
      .strict()
      .describe("Requested AI Decide selector."),
    turn: z.string().min(1).describe("User-turn identity at the decision boundary."),
    model: z
      .object({
        providerID: z.string().min(1).describe("Resolved OpenCode provider identifier."),
        id: z.string().min(1).describe("Resolved OpenCode model identifier."),
        name: z.string().min(1).describe("Resolved model display name."),
        variant: z.string().min(1).optional().describe("Resolved reasoning variant."),
      })
      .strict()
      .describe("Concrete model selected for the turn."),
    observation: AiDecideObservationSchema.optional().describe("AI Decide routing observation."),
  })
  .strict()
  .describe("Durable per-turn AI Decide model selection.");

export type CodeSelection = z.infer<typeof CodeSelectionSchema>;

/** Decide whether one primary request can reuse its real-model affinity. */
export function reuseAffinity(
  affinity: CodeAffinity | undefined,
  selector: string,
  turn: string,
  mode: AiDecideRoutingMode,
): CodeAffinity | undefined {
  if (!affinity || affinity.selector !== selector || mode === "step") return undefined;
  if (mode === "session" || affinity.turn === turn) return affinity;
  return undefined;
}

/** Stable user-turn identity from OpenCode's canonical messages. */
export function routingTurn(messages: readonly OpenCodeStoredMessage[]): string {
  const users = messages.filter((message) => message.type === "user");
  const current = users.at(-1);
  if (!current) return "no-user";
  return current.id ?? `user-${users.length}-${current.text.slice(0, 80)}`;
}

/** Last assistant content before one native model attempt starts. */
export function outputCheckpoint(
  messages: readonly OpenCodeStoredMessage[],
): Pick<Extract<OpenCodeStoredMessage, { type: "assistant" }>, "id" | "content"> | undefined {
  const assistant = messages.filter((message) => message.type === "assistant").at(-1);
  return assistant ? structuredClone({ id: assistant.id, content: assistant.content }) : undefined;
}

/** Refuse replay after the failed attempt has published content or tool calls. */
export function hasOutputSince(
  messages: readonly OpenCodeStoredMessage[],
  checkpoint: ReturnType<typeof outputCheckpoint>,
): boolean {
  const current = messages.filter((message) => message.type === "assistant").at(-1);
  if (!current) return false;
  return current.id === checkpoint?.id
    ? !isDeepStrictEqual(current.content, checkpoint.content)
    : current.content.length > 0;
}

/** Availability failures may try another configured model; request errors must remain visible. */
export function isAvailabilityFailure(error: SessionRetry["error"]): boolean {
  if (error.type === "provider.content-filter" || error.type === "aborted") {
    return false;
  }
  if (error.type === "provider.auth") {
    return isZeroRateLimitFailure(error);
  }
  if (error.type === "provider.invalid-request") {
    return isAvailabilityStatus(error.status) || isTopLevelToolSchemaFailure(error);
  }
  return (
    isAvailabilityStatus(error.status) ||
    error.type === "provider.no-route" ||
    error.type === "provider.transport" ||
    error.type === "provider.timeout" ||
    error.type === "provider.rate-limit" ||
    error.type === "provider.internal"
  );
}

function isZeroRateLimitFailure(error: SessionRetry["error"]): boolean {
  return error.status === 403 && /\bEndpoint\b.+\brate limit set to 0\b/i.test(error.message);
}

function isTopLevelToolSchemaFailure(error: SessionRetry["error"]): boolean {
  return (
    error.status === 400 &&
    /\binput_schema\b.+\b(?:oneOf|allOf|anyOf)\b.+\btop level\b/i.test(error.message)
  );
}

/** HTTP failures that indicate a missing, saturated, or temporarily unavailable model. */
export function isAvailabilityStatus(status: number | undefined): boolean {
  return (
    status === 404 ||
    status === 408 ||
    status === 429 ||
    (status !== undefined && status >= 500 && status <= 599)
  );
}

/** Resolve the shared selector objective for one virtual OpenCode model. */
export function selectorObjective(selector: string): AiDecideObjective | undefined {
  return codeSelector(selector)?.objective;
}
