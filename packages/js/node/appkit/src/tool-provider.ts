/** AppKit plugin base for tools backed by the native registry helpers. */

import { Plugin, type BasePluginConfig } from "@databricks/appkit";
import {
  executeFromRegistry,
  toolsFromRegistry,
  type AgentToolDefinition,
  type ToolEntry,
  type ToolProvider,
  type ToolRegistry,
} from "@databricks/appkit/beta";

/** MCP metadata capability identifying tools that emit progress before their final result. */
export const STREAMING_TOOL_META_KEY = "dbx.tools/streaming";

/** Delivery options for one agent-tool progress event. */
export interface AgentToolProgressOptions {
  /** Stream the event to active clients without persisting it in message history. */
  readonly transient?: boolean;
}

/** Optional request state supplied by an agent host when dispatching a plugin tool. */
export interface AgentToolExecutionContext {
  /** Trusted application HTTP identity; null marks a local request without forwarded identity. */
  readonly applicationUserId?: string | null;
  /** Resource identity associated with the current agent turn. */
  readonly resourceId?: string;
  /** Conversation identity supplied by the agent host for conversation-scoped tool state. */
  readonly threadId?: string;
  /** Model endpoint selected for the current agent turn. */
  readonly model?: string;
  /** Browser application origin associated with the current agent turn. */
  readonly origin?: string;
  /** Best-effort progress sink validated by the hosting integration. */
  readonly writeProgress?: (event: unknown, options?: AgentToolProgressOptions) => Promise<void>;
}

/** Model-facing projection retained by dbx-tools toolkit adapters. */
export type AgentToolModelOutput = (output: unknown) => unknown;

/** AppKit definition extended with a model-only output projection. */
export type ModelOutputAgentToolDefinition = AgentToolDefinition & {
  readonly toModelOutput?: AgentToolModelOutput;
};

/** Native registry entry extended with a model-only output projection. */
export type ModelOutputToolEntry = ToolEntry & {
  readonly toModelOutput?: AgentToolModelOutput;
};

/**
 * Implements AppKit's `ToolProvider` contract from one native tool registry.
 *
 * Subclasses own only their registry entries. Validation, LLM-friendly schema
 * errors, tool descriptions, and dispatch stay on AppKit's native helpers.
 */
export abstract class ToolRegistryPlugin<TConfig extends BasePluginConfig = BasePluginConfig>
  extends Plugin<TConfig>
  implements ToolProvider
{
  /** Native AppKit tool entries exposed by this plugin. */
  protected abstract get toolRegistry(): ToolRegistry;

  /** Tool definitions offered to an AppKit agent. */
  getAgentTools(): ModelOutputAgentToolDefinition[] {
    const registry = this.toolRegistry;
    return toolsFromRegistry(registry).map((definition) => {
      const entry = registry[definition.name] as
        (ModelOutputToolEntry & { mcp?: unknown }) | undefined;
      if (!entry) return definition;
      return {
        ...definition,
        ...("mcp" in entry ? { mcp: entry.mcp } : {}),
        ...(typeof entry.toModelOutput === "function"
          ? { toModelOutput: entry.toModelOutput }
          : {}),
      };
    });
  }

  /** Validate and dispatch one AppKit agent tool call. */
  executeAgentTool(
    name: string,
    args: unknown,
    signal?: AbortSignal,
    _context?: AgentToolExecutionContext,
  ): Promise<unknown> {
    return executeFromRegistry(this.toolRegistry, name, args, signal);
  }
}
