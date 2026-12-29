/** Native Mastra MCP discovery for plugin-provided services. */
import { randomUUID } from "node:crypto";
import type { PluginContextLike } from "@dbx-tools/appkit";
import { closeCache, createCache, getOrSet } from "@dbx-tools/cache";
import { isRecord, log, toError } from "@dbx-tools/shared-core";
import { AGENT_STATUS_PART_TYPE, type AgentStatusPartData } from "@dbx-tools/shared-mastra";
import type { InputProcessor } from "@mastra/core/processors";
import { MASTRA_THREAD_ID_KEY, type RequestContext } from "@mastra/core/request-context";
import type { Tool, ToolHooks } from "@mastra/core/tools";
import {
  getMcpCallToolContent,
  MCPClient,
  type RequireToolApproval,
  type RequireToolApprovalContext,
  type RequireToolApprovalFn,
  type SerializableMCPToolCatalog,
} from "@mastra/mcp";
import { ImageContentSchema } from "@modelcontextprotocol/core";
import { createMcpSkillTools } from "./_mcp-skills.ts";
import type { MastraTools } from "./agents.ts";
import type { MastraMcpProvider } from "./mcp.ts";
import { MASTRA_APPLICATION_USER_KEY, MASTRA_MCP_APPROVAL_RUN_KEY } from "./request-context.ts";

/** Avoid a waiting indicator for discovery that completes within one UI frame batch. */
export const MCP_READINESS_PROGRESS_DELAY_MS = 150;
const logger = log.logger("mastra/mcp");

/**
 * Mastra gives the model only the text of a structured MCP result. Add the images
 * the server returned beside it, so a model can look at what a tool rendered.
 */
function attachImageOutput(tools: MastraTools): void {
  for (const tool of Object.values(tools) as Tool[]) {
    const textOutput = tool.toModelOutput;
    if (!textOutput) continue;
    tool.toModelOutput = async (result) => {
      const output = await textOutput(result);
      const content = getMcpCallToolContent(result);
      const images = (Array.isArray(content) ? content : []).flatMap((part) => {
        const image = ImageContentSchema.safeParse(part);
        return image.success ? [image.data] : [];
      });
      if (!images.length) return output;
      const text = isRecord(output) && output.type === "text" ? output.value : result;
      return {
        type: "content",
        value: [
          { type: "text", text: typeof text === "string" ? text : JSON.stringify(text) },
          ...images.map(({ data, mimeType }) => ({
            type: "image-data",
            data,
            mediaType: mimeType,
          })),
        ],
      };
    };
  }
}

const nonDestructive = ({
  annotations,
}: Pick<RequireToolApprovalContext, "annotations">): boolean =>
  annotations?.readOnlyHint === false && annotations.destructiveHint === false;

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
export function registerMCP(context: PluginContextLike | undefined, servers?: readonly string[]) {
  const providers = [...(context?.getPlugins() ?? [])].filter(
    (entry): entry is [string, (typeof entry)[1] & MastraMcpProvider] =>
      (!servers || servers.includes(entry[0])) &&
      typeof (entry[1] as Partial<MastraMcpProvider>).mastraMcpServer === "function",
  );
  const scope = randomUUID();
  const catalogs = createCache({ ttl: "5m" });
  // These are process-local grants, not part of the persistent tool catalog.
  // Eviction or a restart only restores the native individual approval gate.
  const approvals = createCache({ ttl: "1h", maxEntries: 1_000 });
  const approvalPolicies = new Map(
    providers.map(([name, provider]) => {
      const callbacks = new Map<RequireToolApproval, RequireToolApprovalFn>();
      const definitionOf = async (call: RequireToolApprovalContext) => {
        const identity = call.requestContext?.[MASTRA_APPLICATION_USER_KEY];
        if (typeof identity !== "string" && identity !== null) return undefined;
        const id = JSON.stringify([scope, identity]);
        // A long turn outlives the catalog, so reload it instead of asking again.
        const client = active.get(id);
        const catalog = client
          ? await loadDefinitions(id, client)
          : await catalogs.get<SerializableMCPToolCatalog>(id);
        return catalog?.[name]?.[call.toolName];
      };
      const groupKey = async (call: RequireToolApprovalContext): Promise<string | undefined> => {
        if (!provider.mastraMcpApprovalScope || !nonDestructive(call)) return undefined;
        const identity = call.requestContext?.[MASTRA_APPLICATION_USER_KEY];
        const runId = call.requestContext?.[MASTRA_MCP_APPROVAL_RUN_KEY];
        const threadId = call.requestContext?.[MASTRA_THREAD_ID_KEY];
        if (
          (typeof identity !== "string" && identity !== null) ||
          typeof runId !== "string" ||
          !runId ||
          typeof threadId !== "string" ||
          !threadId
        ) {
          return undefined;
        }
        const definition = await definitionOf(call);
        if (!definition) return undefined;
        const resource = provider.mastraMcpApprovalScope(call, definition);
        return resource ? JSON.stringify([identity, threadId, runId, name, resource]) : undefined;
      };
      return [
        name,
        {
          groupKey,
          wrap(base: RequireToolApproval): RequireToolApprovalFn {
            let callback = callbacks.get(base);
            if (!callback) {
              callback = async (call) => {
                if (!(typeof base === "function" ? await base(call) : base)) return false;
                try {
                  const key = await groupKey(call);
                  return !key || (await approvals.get(key)) !== true;
                } catch (error) {
                  logger.warn("MCP approval scope unavailable; requiring individual approval", {
                    error: toError(error),
                  });
                  return true;
                }
              };
              callbacks.set(base, callback);
            }
            return callback;
          },
        },
      ] as const;
    }),
  );
  const transformProviders = new Map(
    providers.filter(([, provider]) => typeof provider.mastraMcpToolTransform === "function"),
  );
  // `toolsFromDefinitions` has no transform option, so attach each provider's
  // native transform to the tools it just hydrated. Tools are rebuilt per
  // resolve; execution, schemas, approval callbacks and metadata stay native.
  const attachProviderTransforms = (
    tools: Awaited<ReturnType<MCPClient["toolsFromDefinitions"]>>,
    definitions: SerializableMCPToolCatalog,
  ): void => {
    if (!transformProviders.size) return;
    for (const tool of Object.values(tools)) {
      const serverName = tool.mcpMetadata?.serverName;
      const provider = serverName ? transformProviders.get(serverName) : undefined;
      if (!serverName || !provider) continue;
      const definition = definitions[serverName]?.[tool.id.slice(serverName.length + 1)];
      const transform = definition ? provider.mastraMcpToolTransform?.(definition) : undefined;
      if (transform) tool.transform = transform;
    }
  };
  // Keep one live entry per stable Mastra client id. Mastra may replace a
  // client when its server configuration changes; remove the superseded
  // instance so this set cannot grow across repeated request resolution.
  const active = new Map<string, MCPClient>();
  let closed = false;

  const loadDefinitions = (id: string, client: MCPClient) =>
    getOrSet(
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

  const connection = async (requestContext: RequestContext) => {
    if (closed) throw new Error("MCP connections are shutting down.");
    if (!providers.length) return undefined;
    const identity = requestContext.get(MASTRA_APPLICATION_USER_KEY);
    if (typeof identity !== "string" && identity !== null) return undefined;
    const servers = Object.fromEntries(
      (
        await Promise.all(
          providers.map(async ([name, provider]) => {
            const server = await provider.mastraMcpServer(identity);
            if (!server) return [];
            const policy = approvalPolicies.get(name);
            return [
              [
                name,
                (provider.mastraMcpApprovalScope || provider.mastraMcpRunsWithoutApproval) &&
                server.requireToolApproval &&
                policy
                  ? { ...server, requireToolApproval: policy.wrap(server.requireToolApproval) }
                  : server,
              ] as const,
            ];
          }),
        )
      ).flat(),
    );
    if (closed) throw new Error("MCP connections are shutting down.");
    if (!Object.keys(servers).length) return undefined;
    // A stable explicit id opts into Mastra's own instance cache. Scope it
    // to this app and trusted user, never a durable resource or client turn.
    const id = JSON.stringify([scope, identity]);
    const client = new MCPClient({ id, servers, registerProcessHooks: false });
    const previous = active.get(id);
    if (previous && previous !== client) active.delete(id);
    active.set(id, client);
    return { client, servers: new Set(Object.keys(servers)), id };
  };
  const skillTools = createMcpSkillTools(connection);
  // A provider's verdict depends only on the definition, so clear the gate on the tool
  // itself. Mastra then treats it as an ordinary tool, which Code Mode can call.
  const clearApproval = (
    tools: Awaited<ReturnType<MCPClient["toolsFromDefinitions"]>>,
    definitions: SerializableMCPToolCatalog,
  ): void => {
    for (const tool of Object.values(tools)) {
      const annotations = tool.mcp?.annotations;
      if (annotations?.readOnlyHint !== true && !nonDestructive({ annotations })) continue;
      const serverName = tool.mcpMetadata?.serverName ?? "";
      const definition = definitions[serverName]?.[tool.id.slice(serverName.length + 1)];
      const provider = providers.find(([name]) => name === serverName)?.[1];
      if (!definition || !provider?.mastraMcpRunsWithoutApproval?.(definition)) continue;
      tool.requireApproval = false;
      tool.needsApprovalFn = undefined;
    }
  };
  const resolveUnmemoized = async (requestContext: RequestContext): Promise<MastraTools> => {
    const connected = await connection(requestContext);
    if (!connected) return {};
    const { client, id } = connected;
    const definitions = await loadDefinitions(id, client);
    if (closed) throw new Error("MCP connections are shutting down.");
    if (!definitions) throw new Error("MCP tool definitions are unavailable.");
    const tools = await client.toolsFromDefinitions({ definitions });
    attachProviderTransforms(tools, definitions);
    attachImageOutput(tools);
    clearApproval(tools, definitions);
    return { ...tools, ...skillTools };
  };

  // Keyed by the context object, not stored on it: a persisted context would
  // restore the promise as an empty object and resume without MCP tools.
  const resolved = new WeakMap<RequestContext, Promise<MastraTools>>();
  const resolve = (requestContext: RequestContext): Promise<MastraTools> => {
    if (closed) return Promise.reject(new Error("MCP connections are shutting down."));
    let pending = resolved.get(requestContext);
    if (!pending) {
      pending = resolveUnmemoized(requestContext);
      resolved.set(requestContext, pending);
      void pending.catch(() => {
        if (resolved.get(requestContext) === pending) resolved.delete(requestContext);
      });
    }
    return pending;
  };

  return {
    available: providers.length > 0,
    resolve,
    /** Native hooks run only after Mastra's approval gate; no execute wrappers are installed. */
    approvalHooks(requestContext: RequestContext): ToolHooks {
      let tools: Promise<MastraTools> | undefined;
      return {
        async afterToolCall({ toolName, input, output, error }) {
          if (
            closed ||
            error ||
            (isRecord(output) && output.isError === true) ||
            !providers.some(([, provider]) => provider.mastraMcpApprovalScope)
          ) {
            return;
          }
          try {
            tools ??= resolve(requestContext);
            const tool = (await tools)[toolName] as Tool | undefined;
            const serverName = tool?.mcpMetadata?.serverName;
            const policy = serverName ? approvalPolicies.get(serverName) : undefined;
            if (!tool?.needsApprovalFn || !serverName || !policy) return;
            const context = Object.fromEntries(requestContext.entries());
            const call = {
              toolName: tool.id.slice(serverName.length + 1),
              args: input as RequireToolApprovalContext["args"],
              annotations: tool.mcp?.annotations,
              requestContext: context,
            };
            const key = await policy.groupKey(call);
            if (key && (await tool.needsApprovalFn(input, { requestContext: context }))) {
              await approvals.set(key, true);
            }
          } catch (error) {
            // Optional reuse must not turn a completed write into a reported failure.
            tools = undefined;
            logger.warn("MCP approval reuse unavailable; next write requires approval", {
              error: toError(error),
            });
          }
        },
      };
    },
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
        closeCache(approvals),
        ...[...active.values()].map((client) => client.disconnect()),
      ]);
      active.clear();
    },
  };
}
