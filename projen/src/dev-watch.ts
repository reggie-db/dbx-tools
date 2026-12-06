/** Root task and CLI defaults for the generic development command watcher. */

/** Projen task exposed as `bun run dev:watch`. */
export const DEV_WATCH_TASK = "dev:watch";
/** Shipped task entrypoint invoked by {@link DEV_WATCH_TASK}. */
export const DEV_WATCH_SCRIPT = "dev-watch.ts";
/** Quiet period after the last backend change before restarting. */
export const DEV_RESTART_DEBOUNCE_MS = 300;
/** Interactive key that requests an immediate restart or applies pending changes. */
export const DEV_RESTART_KEY = "r";
/** Interactive key that toggles paused backend reloads. */
export const DEV_PAUSE_KEY = "p";
/**
 * Files the running AppKit dev server writes itself. Watching them would let a
 * backend boot schedule its own restart.
 */
export const DEV_WATCH_GENERATED_IGNORES: readonly string[] = [
  "**/shared/appkit-types/**",
  "**/config/metric-views/metadata.generated.json",
];
/** Environment key AppKit reads for its listen port. */
export const DEV_APP_PORT_ENV = "DATABRICKS_APP_PORT";
/** AppKit's default listen port. */
export const DEV_APP_PORT_DEFAULT = 8_000;
/** Vite's default HMR websocket port; scanned upward for a free one. */
export const DEV_HMR_PORT_DEFAULT = 24_678;
/** Ports scanned upward from each default. */
export const DEV_PORT_SCAN_SPAN = 100;
/** How long a restart waits for the previous backend to release its ports. */
export const DEV_PORT_RELEASE_TIMEOUT_MS = 5_000;
/** Graceful termination window for the supervised backend process tree. */
export const DEV_CHILD_TERMINATE_TIMEOUT_MS = 2_000;
/** Forced termination window after {@link DEV_CHILD_TERMINATE_TIMEOUT_MS}. */
export const DEV_CHILD_KILL_TIMEOUT_MS = 2_000;
/** Upper bound for stopping all persistent development services on exit. */
export const DEV_SERVICE_STOP_TIMEOUT_MS = 10_000;
