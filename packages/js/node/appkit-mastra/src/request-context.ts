/** Request-context key containing the browser application's canonical origin. */
export const MASTRA_ORIGIN_KEY = "mastra__origin";

/** Trusted HTTP identity used by application-local plugin storage, separate from credential identity. */
export const MASTRA_APPLICATION_USER_KEY = "mastra__applicationUserId";

/** Server-minted turn token for process-local MCP approval reuse. */
export const MASTRA_MCP_APPROVAL_RUN_KEY = "mastra__mcpApprovalRunId";

/** Per-run native MCP tool resolution promise. */
export const MASTRA_MCP_RESOLVED_TOOLS_KEY = "mastra__resolved_mcp_tools";

/** Per-run Code Mode resolution promise. */
export const MASTRA_RESOLVED_CODE_MODE_KEY = "mastra__resolved_code_mode";

