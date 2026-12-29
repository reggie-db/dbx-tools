/** Request-context key containing the browser application's canonical origin. */
export const MASTRA_ORIGIN_KEY = "mastra__origin";

/** Trusted HTTP identity used by application-local plugin storage, separate from credential identity. */
export const MASTRA_APPLICATION_USER_KEY = "mastra__applicationUserId";

/** Tool call that delegated the running agent, so its own calls can be shown under it. */
export const MASTRA_DELEGATION_CALL_KEY = "mastra__delegationToolCallId";

/** Server-minted turn token for process-local MCP approval reuse. */
export const MASTRA_MCP_APPROVAL_RUN_KEY = "mastra__mcpApprovalRunId";
