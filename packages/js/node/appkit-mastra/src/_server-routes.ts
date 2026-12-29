/** Private route patterns shared by the optional Express adapter and API gate. */

/** Mount-relative agent inference paths. */
export const AGENT_INFERENCE =
  /^\/agents\/[^/]+\/(stream|generate|network|resume-stream|approve-tool-call|decline-tool-call|approve-network-tool-call|decline-network-tool-call)/i;

/** Mount-relative read-only agent metadata. */
export const AGENT_METADATA = /^\/agents(\/[^/]+)?$/;
/** Persisted approval discovery for one agent. */
export const AGENT_SUSPENDED_RUNS = /^\/agents\/[^/]+\/suspended-runs$/i;
/** Official AI SDK UI stream route, including resume continuations. */
export const AGENT_CHAT = /^\/chat\/[^/]+$/i;
/** Durable run observation for one agent-owned chat stream. */
export const AGENT_CHAT_RUN = /^\/chat\/[^/]+\/runs\/[^/]+$/i;
/** Workflow start and resume stream. The capture is the workflow id. */
export const WORKFLOW_STREAM = /^\/route\/workflows\/([^/]+)\/stream\/?$/i;
/** Explicit cancellation for one durable chat run. */
export const AGENT_CHAT_RUN_ABORT = /^\/chat\/[^/]+\/runs\/[^/]+\/abort$/i;
/** Native resource-scoped memory reads used by history and the thread list. */
export const MEMORY_READ = /^\/memory\/threads(?:\/[^/]+(?:\/messages)?)?$/i;
/** Native thread rename/delete routes. */
export const MEMORY_THREAD_MUTATION = /^\/memory\/threads\/[^/]+$/i;
