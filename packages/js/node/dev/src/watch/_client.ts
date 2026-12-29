/// <reference lib="dom" />
/// <reference types="vite/client" />
/**
 * Browser status client injected by {@link devLoopPlugin} during development.
 *
 * Shows one compact status line in the bottom-right corner: a short confirmation
 * when Vite applies a UI update, a persistent notice with an Apply action while
 * backend changes are held, and restart progress. It renders nothing until there
 * is something to report.
 */

import {
  DEV_LOOP_APPLY_ROUTE,
  DEV_LOOP_EVENT,
  DEV_LOOP_REQUEST_EVENT,
  parseDevLoopState,
  type DevLoopState,
} from "./dev-loop.ts";

const STARTED_AT_KEY = "dbx-tools:dev-loop:started-at";
const TRANSIENT_MS = 2_500;

const root = document.createElement("div");
root.setAttribute("role", "status");
root.setAttribute("aria-live", "polite");
root.style.cssText = [
  "position:fixed",
  "right:12px",
  "bottom:12px",
  "z-index:2147483647",
  "display:none",
  "align-items:center",
  "gap:8px",
  "max-width:min(360px, calc(100vw - 24px))",
  "padding:6px 10px",
  "border-radius:6px",
  "background:rgba(17,24,39,0.92)",
  "color:#f9fafb",
  "font:12px/1.4 system-ui, sans-serif",
  "box-shadow:0 2px 8px rgba(0,0,0,0.25)",
].join(";");
const message = document.createElement("span");
const action = document.createElement("button");
action.type = "button";
action.style.cssText = [
  "border:1px solid rgba(249,250,251,0.5)",
  "border-radius:4px",
  "background:transparent",
  "color:inherit",
  "font:inherit",
  "padding:1px 8px",
  "cursor:pointer",
].join(";");
const dismiss = document.createElement("button");
dismiss.type = "button";
dismiss.textContent = "Dismiss";
dismiss.setAttribute("aria-label", "Dismiss development status");
dismiss.style.cssText = action.style.cssText + ";border-color:transparent";
dismiss.onclick = () => hide();
root.append(message, action, dismiss);
document.body.append(root);

let hideTimer: ReturnType<typeof setTimeout> | undefined;
let lastState: DevLoopState | undefined;

function show(
  text: string,
  options: {
    transient?: boolean;
    title?: string;
    actionLabel?: string;
    onAction?: () => void;
  } = {},
): void {
  clearTimeout(hideTimer);
  message.textContent = text;
  root.title = options.title ?? "";
  action.style.display = options.actionLabel ? "" : "none";
  action.textContent = options.actionLabel ?? "";
  action.onclick = options.onAction ?? null;
  root.style.display = "flex";
  if (options.transient) hideTimer = setTimeout(hide, TRANSIENT_MS);
}

function hide(): void {
  clearTimeout(hideTimer);
  root.style.display = "none";
}

async function applyPending(): Promise<void> {
  action.disabled = true;
  try {
    const response = await fetch(DEV_LOOP_APPLY_ROUTE, { method: "POST" });
    if (!response.ok) show(`Apply failed (${response.status}); press r in the terminal`);
  } catch {
    show("Apply failed; press r in the terminal");
  } finally {
    action.disabled = false;
  }
}

function fileName(path: string): string {
  return path.split("/").pop() ?? path;
}

function render(state: DevLoopState): void {
  const previous = lastState;
  lastState = state;
  if (state.phase === "restarting") {
    show("Restarting backend...");
    return;
  }
  if (state.phase === "exited") {
    show("Backend exited; start the development command again");
    return;
  }
  if (state.pending.length > 0) {
    const count = state.pending.length;
    show(`Backend changes pending (${count} file${count === 1 ? "" : "s"})`, {
      title: state.pending.join("\n"),
      actionLabel: "Apply",
      onAction: () => void applyPending(),
    });
    return;
  }
  const seenStartedAt = Number(sessionStorage.getItem(STARTED_AT_KEY) ?? "0");
  sessionStorage.setItem(STARTED_AT_KEY, String(state.startedAt));
  if (seenStartedAt > 0 && seenStartedAt !== state.startedAt) {
    show("Backend restarted", { transient: true });
  } else if (previous && previous.pending.length > 0) {
    hide();
  } else if (!previous && state.paused) {
    show("Backend reload paused; UI updates stay live", { transient: true });
  } else if (previous && previous.paused !== state.paused) {
    show(state.paused ? "Backend reload paused" : "Backend reload resumed", { transient: true });
  }
}

const hot = import.meta.hot;
if (hot) {
  hot.on(DEV_LOOP_EVENT, (data: unknown) => {
    const state = parseDevLoopState(JSON.stringify(data));
    if (state) render(state);
  });
  hot.send(DEV_LOOP_REQUEST_EVENT);
  hot.on("vite:afterUpdate", (payload: { updates: readonly { path: string }[] }) => {
    if (lastState && lastState.phase !== "running") return;
    if (lastState && lastState.pending.length > 0) return;
    const paths = [...new Set(payload.updates.map((update) => fileName(update.path)))];
    if (paths.length === 0) return;
    show(`UI updated: ${paths.slice(0, 3).join(", ")}${paths.length > 3 ? ", ..." : ""}`, {
      transient: true,
    });
  });
}
