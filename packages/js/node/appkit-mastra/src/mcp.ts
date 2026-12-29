/** Built-in Mastra MCP endpoint configuration. */

import type { ServerMCPConfig } from "@mastra/core/server";
import type { ToolAction, ToolPayloadTransform } from "@mastra/core/tools";
import type {
  MastraMCPServerDefinition,
  RequireToolApprovalContext,
  SerializableMCPToolDefinition,
} from "@mastra/mcp";

import type { MastraTools } from "./agents.ts";
import type { MastraMcpConfig } from "./config.ts";

/** Mount-relative path of the single Streamable HTTP MCP endpoint. */
export const MASTRA_MCP_PATH = "/mcp";

/**
 * A sibling plugin supplying a native MCP connection for the trusted application user.
 * `buildAgents` discovers providers automatically through `registerMCP`.
 */
export interface MastraMcpProvider {
  /**
   * Lazily prepare the service and await its MCP-aware health endpoint or readiness
   * loader before returning native transport settings. Coalesce startup and retain
   * successful readiness in the service owner, without blocking application setup.
   * Return `undefined` when this provider is disabled for the caller.
   *
   * The caller supplies trusted application identity, or `null` for local anonymous
   * use; it never supplies a durable resource ID. Keep configuration callbacks
   * referentially stable so Mastra can reuse its native client across turns.
   * Do not translate schemas, enumerate tools, or open an MCP client here.
   */
  mastraMcpServer(applicationUserId: string | null): Promise<MastraMCPServerDefinition | undefined>;
  /**
   * Resource scope for repeated non-destructive writes approved within one run.
   * Return undefined for implicit targets or operations that must remain individually gated.
   * The host adds trusted caller, thread, run and provider boundaries. This callback
   * identifies a resource; it cannot authorize an operation or override native approval.
   */
  mastraMcpApprovalScope?(
    call: RequireToolApprovalContext,
    definition: SerializableMCPToolDefinition,
  ): string | undefined;
  /**
   * Whether one explicitly non-destructive write may run without asking the user.
   * Return true only for reversible changes to the caller's own content. Sharing,
   * publishing, access and account operations must keep the native approval gate.
   * The host ignores this for tools not annotated `destructiveHint: false`.
   */
  mastraMcpRunsWithoutApproval?(definition: SerializableMCPToolDefinition): boolean;
  /**
   * Native Mastra display and transcript payload transform for one discovered tool.
   * The host attaches it to the hydrated tool, so browser streams, approval and
   * suspension cards, persisted transcripts and replay carry the provider's
   * projection while the tool and the current model step keep the raw values.
   * Return undefined to leave the tool unchanged. Runs against the cached native
   * definition: perform no network calls and keep the result deterministic.
   */
  mastraMcpToolTransform?(
    definition: SerializableMCPToolDefinition,
  ): ToolPayloadTransform | undefined;
}

/** Native Mastra tools that can be registered on the application instance. */
export type RegisteredMastraTools = Record<
  string,
  ToolAction<any, any, any, any, any, any, unknown>
>;

/** Keep native Mastra tools and leave provider-owned tools on their agents. */
export function registeredMastraTools(tools: MastraTools): RegisteredMastraTools {
  return Object.fromEntries(
    Object.entries(tools ?? {}).filter((entry): entry is [string, RegisteredMastraTools[string]] =>
      isRegisterableTool(entry[1]),
    ),
  );
}

/** Configure Mastra's built-in MCP endpoint. */
export function mcpServerOptions(opts: {
  tools: MastraTools;
  config?: MastraMcpConfig;
  name: string;
}): ServerMCPConfig {
  const { tools, config = {}, name } = opts;
  const entries = Object.entries(tools ?? {});
  const approvalGated = entries
    .filter(([, tool]) => requiresApproval(tool))
    .map(([key, tool]) => toolId(tool, key));
  const included = entries
    .filter(([, tool]) => !requiresApproval(tool))
    .filter(([, tool]) => config.allowWrites === true || isReadOnly(tool))
    .map(([key, tool]) => toolId(tool, key));

  return {
    enabled: true,
    path: MASTRA_MCP_PATH,
    toolsets: ["agents", "workflows", "tools"],
    include: { tools: included },
    exclude: { tools: approvalGated },
    ...(config.featuredAgents?.length || config.featuredWorkflows?.length
      ? {
          featured: {
            ...(config.featuredAgents?.length ? { agents: config.featuredAgents } : {}),
            ...(config.featuredWorkflows?.length ? { workflows: config.featuredWorkflows } : {}),
          },
        }
      : {}),
    serverInfo: {
      name,
      ...config.serverInfo,
    },
  };
}

function requiresApproval(tool: unknown): boolean {
  if (!tool || typeof tool !== "object") return false;
  const candidate = tool as { requireApproval?: unknown; needsApprovalFn?: unknown };
  return candidate.requireApproval === true || typeof candidate.needsApprovalFn === "function";
}

function isReadOnly(tool: unknown): boolean {
  if (!tool || typeof tool !== "object") return false;
  return (
    (
      tool as {
        mcp?: { annotations?: { readOnlyHint?: boolean } };
      }
    ).mcp?.annotations?.readOnlyHint === true
  );
}

function toolId(tool: unknown, fallback: string): string {
  if (tool && typeof tool === "object") {
    const id = (tool as { id?: unknown }).id;
    if (typeof id === "string" && id.length > 0) return id;
  }
  return fallback;
}

function isRegisterableTool(tool: unknown): tool is RegisteredMastraTools[string] {
  if (!tool || typeof tool !== "object") return false;
  const candidate = tool as { id?: unknown; description?: unknown };
  return typeof candidate.id === "string" && typeof candidate.description === "string";
}
