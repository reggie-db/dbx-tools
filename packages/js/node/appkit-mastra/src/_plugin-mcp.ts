/** Native Mastra MCP discovery for sibling managed services. */
import { randomUUID } from "node:crypto";
import type { PluginContextLike } from "@dbx-tools/appkit";
import { closeCache, createCache, getOrSet } from "@dbx-tools/cache";
import type { RequestContext } from "@mastra/core/request-context";
import { MCPClient } from "@mastra/mcp";
import type { MastraTools } from "./agents.ts";
import type { MastraMcpProvider } from "./mcp.ts";
import { MASTRA_APPLICATION_USER_KEY } from "./request-context.ts";

/**
 * Register native MCP loaders. Each loader awaits its service's readiness;
 * Mastra owns connection reuse, protocol negotiation, and tool hydration.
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

  return {
    available: providers.length > 0,
    async resolve(requestContext: RequestContext): Promise<MastraTools> {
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
