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
 * This module is dependency-free so the browser status client can import it.
 */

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
/** One watcher phase. */
export type DevLoopPhase = (typeof DEV_LOOP_PHASES)[number];

/** Watcher state relayed to the browser. */
export interface DevLoopState {
  /** Current backend supervision phase. */
  readonly phase: DevLoopPhase;
  /** Whether backend restarts are held until explicitly applied. */
  readonly paused: boolean;
  /** Repository-relative backend files changed since the current backend started. */
  readonly pending: readonly string[];
  /** Epoch milliseconds when the current backend process was started. */
  readonly startedAt: number;
}

/**
 * Parse serialized watcher state, returning `undefined` for anything that is not
 * a complete {@link DevLoopState} (for example a partially written file).
 */
export function parseDevLoopState(text: string): DevLoopState | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (typeof value !== "object" || value === null) return undefined;
  const { phase, paused, pending, startedAt } = value as Record<string, unknown>;
  if (!DEV_LOOP_PHASES.includes(phase as DevLoopPhase)) return undefined;
  if (typeof paused !== "boolean" || typeof startedAt !== "number") return undefined;
  if (!Array.isArray(pending) || !pending.every((item) => typeof item === "string")) {
    return undefined;
  }
  return { phase: phase as DevLoopPhase, paused, pending, startedAt };
}
