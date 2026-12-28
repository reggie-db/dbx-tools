/**
 * Contract shared by the development watcher (`dev:watch`) and the dev-only Vite
 * plugin that runs inside the supervised AppKit backend.
 *
 * The watcher owns a small state directory and passes its path to the child
 * through {@link DEV_LOOP_STATE_DIR_ENV}. It rewrites {@link DEV_LOOP_STATE_FILE}
 * whenever its phase, pause mode, or pending backend changes move. The Vite
 * plugin relays that state to browsers over Vite's HMR channel and records
 * browser apply requests in {@link DEV_LOOP_APPLY_FILE}, which the watcher
 * treats like the terminal restart key.
 *
 * The browser status client imports this schema-owned contract through Vite.
 */

import { z } from "zod";

/** Exact process-environment key naming the watcher state directory. */
export const DEV_LOOP_STATE_DIR_ENV = "DBX_TOOLS_DEV_LOOP_STATE_DIR";
/**
 * Exact process-environment key carrying the Vite HMR websocket port the watcher
 * reserved for this backend, so concurrent apps never share Vite's fixed default.
 */
export const DEV_LOOP_HMR_PORT_ENV = "DBX_TOOLS_DEV_HMR_PORT";
/** File inside the state directory holding the latest {@link DevLoopState}. */
export const DEV_LOOP_STATE_FILE = "state.json";
/** File inside the state directory the Vite plugin writes to request a restart. */
export const DEV_LOOP_APPLY_FILE = "apply";
/** Vite custom HMR event carrying {@link DevLoopState} to the browser. */
export const DEV_LOOP_EVENT = "dbx-tools:dev-loop";
/** Vite custom HMR event the browser client sends to request the current state. */
export const DEV_LOOP_REQUEST_EVENT = "dbx-tools:dev-loop:request";
/** Dev-only backend route the browser posts to when applying pending changes. */
export const DEV_LOOP_APPLY_ROUTE = "/__dbx-tools/dev-loop/apply";

/** Watcher phases visible to the browser. */
export const DEV_LOOP_PHASES = ["running", "restarting", "exited"] as const;

/** Watcher phase visible to the browser. */
export const DevLoopPhaseSchema = z
  .enum(DEV_LOOP_PHASES)
  .describe("Current development watcher supervision phase");

/** Watcher phase visible to the browser. */
export type DevLoopPhase = z.infer<typeof DevLoopPhaseSchema>;

/** Watcher state persisted on disk and relayed to the browser. */
export const DevLoopStateSchema = z
  .object({
    phase: DevLoopPhaseSchema.describe("Current backend supervision phase"),
    paused: z.boolean().describe("Whether backend restarts are held until explicitly applied"),
    pending: z
      .array(z.string())
      .describe("Repository-relative backend files changed since the backend started"),
    startedAt: z
      .number()
      .nonnegative()
      .describe("Epoch milliseconds when the current backend process started"),
  })
  .describe("Development watcher state persisted for the Vite status client");

/** Watcher state persisted on disk and relayed to the browser. */
export type DevLoopState = z.infer<typeof DevLoopStateSchema>;

/**
 * Parse serialized watcher state, returning `undefined` for anything that is not
 * a complete {@link DevLoopState} (for example a partially written file).
 */
export function parseDevLoopState(text: string): DevLoopState | undefined {
  try {
    const parsed = DevLoopStateSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
