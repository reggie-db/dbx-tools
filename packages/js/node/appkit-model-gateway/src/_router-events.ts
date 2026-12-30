/**
 * Observer contract for router calls (AI Decide and Smart Router decisions).
 *
 * Routers report each call; the gateway turns reports into `router.*` events.
 *
 * @module
 */

import type { ModelEvent } from "@dbx-tools/shared-model";

type RouterCompleted = Extract<ModelEvent, { type: "router.completed" }>;

/** One finished router call, without event envelope fields. */
export type RouterAttempt = Pick<
  RouterCompleted,
  "router" | "profileIndex" | "attempt" | "status" | "durationMs" | "errorCategory" | "failureStage"
>;

/** Callbacks a router invokes around each call it makes. */
export interface RouterObserver {
  readonly started?: (attempt: Pick<RouterAttempt, "router" | "profileIndex" | "attempt">) => void;
  readonly completed?: (attempt: RouterAttempt) => void;
}
