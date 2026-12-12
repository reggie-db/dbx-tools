/**
 * Deterministic OpenCode routing affinity rules.
 *
 * @module
 */

import { AiDecideObservationSchema, type AiDecideObjective } from "@dbx-tools/shared-model";
import { z } from "zod";

import type { AiDecideRoutingMode } from "./config.ts";
import type { OpenCodeStoredMessage } from "./messages.ts";
import { codeSelector } from "./selectors.ts";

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

/** Resolve the shared selector objective for one virtual OpenCode model. */
export function selectorObjective(selector: string): AiDecideObjective | undefined {
  return codeSelector(selector)?.objective;
}
