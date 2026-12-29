/** Request-context key containing the browser application's canonical origin. */
export const MASTRA_ORIGIN_KEY = "mastra__origin";

/** Trusted HTTP identity used by application-local plugin storage, separate from credential identity. */
export const MASTRA_APPLICATION_USER_KEY = "mastra__applicationUserId";

/** Tool call that delegated the running agent, so its steps can be shown under that call. */
export const MASTRA_DELEGATION_CALL_KEY = "mastra__delegationToolCallId";

/**
 * The call a tool's progress belongs to. A delegated agent's chat only knows the call that
 * delegated to it, so progress from inside a sub-agent is reported on that call.
 */
export function progressToolCallId(
  requestContext: { get(key: string): unknown } | undefined,
  ownCallId: string | undefined,
): string | undefined {
  const delegatedBy = requestContext?.get(MASTRA_DELEGATION_CALL_KEY);
  return typeof delegatedBy === "string" && delegatedBy ? delegatedBy : ownCallId;
}

/** Server-minted turn token for process-local MCP approval reuse. */
export const MASTRA_MCP_APPROVAL_RUN_KEY = "mastra__mcpApprovalRunId";
