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

import type { ToolCallerOptions } from "./caller.ts";

/** MCP metadata capability identifying tools that emit progress before their final result. */
export const STREAMING_TOOL_META_KEY = "dbx.tools/streaming";

/** Delivery options for one agent-tool progress event. */
export interface AgentToolProgressOptions {
  /** Stream the event to active clients without persisting it in message history. */
  readonly transient?: boolean;
  /** Nested call this event belongs to, announced earlier by a `tool_call` event. */
  readonly callId?: string;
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

/** Fields dbx-tools hosts read in addition to AppKit's native tool contract. */
export interface AgentToolHostOptions {
  /** Model-only output projection. */
  readonly toModelOutput?: AgentToolModelOutput;
  /** Credential policy and lifetime budget enforced by the agent host. */
  readonly caller?: ToolCallerOptions;
}

/** AppKit definition extended with dbx-tools host options. */
export type ModelOutputAgentToolDefinition = AgentToolDefinition & AgentToolHostOptions;

/** Native registry entry extended with dbx-tools host options. */
export type ModelOutputToolEntry = ToolEntry & AgentToolHostOptions;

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
        ...(entry.caller ? { caller: entry.caller } : {}),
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
