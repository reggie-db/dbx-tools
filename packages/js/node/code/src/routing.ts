/**
 * Deterministic OpenCode routing affinity rules.
 *
 * @module
 */

import type { AiDecideObjective, AiDecideObservation } from "@dbx-tools/shared-model";

import type { CodeRoutingMode } from "./config.ts";
import type { OpenCodeStoredMessage } from "./messages.ts";
import { codeSelector } from "./selectors.ts";

/** Persisted real-model affinity for one actual OpenCode session. */
export interface CodeAffinity {
  readonly selector: string;
  readonly turn: string;
  readonly model: string;
  readonly reasoningEffort?: string;
  readonly observation?: AiDecideObservation;
}

/** Decide whether one primary request can reuse its real-model affinity. */
export function reuseAffinity(
  affinity: CodeAffinity | undefined,
  selector: string,
  turn: string,
  mode: CodeRoutingMode,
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
