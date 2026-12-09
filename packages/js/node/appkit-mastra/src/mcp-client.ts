/** Native Mastra MCP discovery for plugin-provided services. */
import { randomUUID } from "node:crypto";
import type { PluginContextLike } from "@dbx-tools/appkit";
import { closeCache, createCache, getOrSet } from "@dbx-tools/cache";
import { AGENT_STATUS_PART_TYPE, type AgentStatusPartData } from "@dbx-tools/shared-mastra";
import type { InputProcessor } from "@mastra/core/processors";
import type { RequestContext } from "@mastra/core/request-context";
import { MCPClient } from "@mastra/mcp";
import type { MastraTools } from "./agents.ts";
import type { MastraMcpProvider } from "./mcp.ts";
import { MASTRA_APPLICATION_USER_KEY } from "./request-context.ts";

/** Avoid a waiting indicator for discovery that completes within one UI frame batch. */
export const MCP_READINESS_PROGRESS_DELAY_MS = 150;

/**
 * Register sibling plugins implementing {@link MastraMcpProvider}.
 *
 * Registration performs no network calls. Each provider's loader awaits its
 * service's readiness when `resolve` first needs its connection settings.
 * Mastra owns connection reuse, protocol negotiation, and tool hydration;
 * `@dbx-tools/cache` owns expiring catalogs and coalesced discovery loads.
 *
 * `buildAgents` registers this automatically. Use it directly only when
 * composing an independent agent host, and await `shutdown` when that host stops.
 *
 * @param context - Application plugin registry; service details stay in providers.
 * @returns Lazy request-scoped tool resolution and application-scoped cleanup.
 */
export function registerMCP(context: PluginContextLike | undefined) {
  const providers = [...(context?.getPlugins() ?? [])].filter(
    (entry): entry is [string, (typeof entry)[1] & MastraMcpProvider] =>
      typeof (entry[1] as Partial<MastraMcpProvider>).mastraMcpServer === "function",
  );
  const scope = randomUUID();
  const catalogs = createCache({ ttl: "5m" });
  const active = new Set<MCPClient>();
  let closed = false;

  const resolve = async (requestContext: RequestContext): Promise<MastraTools> => {
    if (closed) throw new Error("MCP connections are shutting down.");
    if (!providers.length) return {};
    const identity = requestContext.get(MASTRA_APPLICATION_USER_KEY);
    if (typeof identity !== "string" && identity !== null) return {};
    const servers = Object.fromEntries(
      (
        await Promise.all(
          providers.map(async ([name, provider]) => {
            const server = await provider.mastraMcpServer(identity);
            return server ? [[name, server] as const] : [];
          }),
        )
      ).flat(),
    );
    if (closed) throw new Error("MCP connections are shutting down.");
    if (!Object.keys(servers).length) return {};
    // A stable explicit id opts into Mastra's own instance cache. Scope it
    // to this app and trusted user, never a durable resource or client turn.
    const id = JSON.stringify([scope, identity]);
    const client = new MCPClient({ id, servers, registerProcessHooks: false });
    active.add(client);
    const definitions = await getOrSet(
      catalogs,
      id,
      async () => {
        const result = await client.listToolDefinitionsWithErrors();
        if (Object.keys(result.errors).length) {
          throw new Error(`MCP discovery failed: ${Object.keys(result.errors).join(", ")}`);
        }
        if (closed) throw new Error("MCP connections are shutting down.");
        return result.definitions;
      },
      { throwErrors: true },
    );
    if (closed) throw new Error("MCP connections are shutting down.");
    if (!definitions) throw new Error("MCP tool definitions are unavailable.");
    return client.toolsFromDefinitions({ definitions });
  };

  return {
    available: providers.length > 0,
    resolve,
    readinessProcessor(): InputProcessor {
      return {
        id: "mcp-readiness",
        async processInput({ messages, requestContext, writer, abortSignal }) {
          if (!requestContext) return messages;
          const id = `mcp-${randomUUID()}`;
          let writes = Promise.resolve();
          const emit = (data: AgentStatusPartData) => {
            if (!writer) return;
            writes = writes
              .then(async () => {
                await writer.custom({ type: AGENT_STATUS_PART_TYPE, data });
              })
              .catch(() => undefined);
          };
          const timer = setTimeout(() => {
            if (abortSignal?.aborted) return;
            emit({
              id,
              label: "Waiting for MCP tools",
              status: "running",
              detail: "Connecting to configured MCP services",
            });
          }, MCP_READINESS_PROGRESS_DELAY_MS);
          try {
            const tools = await resolve(requestContext);
            emit({
              id,
              label: abortSignal?.aborted ? "MCP wait cancelled" : "MCP tools ready",
              status: abortSignal?.aborted ? "cancelled" : "complete",
              detail: abortSignal?.aborted
                ? "Stopped waiting for configured MCP services"
                : `${Object.keys(tools).length} tools available`,
            });
            return messages;
          } catch (error) {
            emit({
              id,
              label: abortSignal?.aborted ? "MCP wait cancelled" : "MCP tools unavailable",
              status: abortSignal?.aborted ? "cancelled" : "error",
              detail: abortSignal?.aborted
                ? "Stopped waiting for configured MCP services"
                : "Could not connect to configured MCP services",
            });
            throw error;
          } finally {
            clearTimeout(timer);
            await writes;
          }
        },
      };
    },
    async shutdown(): Promise<void> {
      closed = true;
      await Promise.all([
        closeCache(catalogs),
        ...[...active].map((client) => client.disconnect()),
      ]);
      active.clear();
    },
  };
}
