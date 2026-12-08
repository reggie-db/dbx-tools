/** AppKit presentation hosting and native MCP tool discovery. */
import { randomUUID } from "node:crypto";
import { basename } from "node:path";
import {
  getCurrentActorId,
  Plugin,
  toPlugin,
  type IAppRouter,
  type PluginManifest,
} from "@databricks/appkit";
import type { AgentToolDefinition, ToolProvider } from "@databricks/appkit/beta";
import {
  responseAbortSignal,
  STREAMING_TOOL_META_KEY,
  type AgentToolExecutionContext,
} from "@dbx-tools/appkit";
import {
  filesystems,
  type MastraFileSystemAdapter,
  type MastraTools,
} from "@dbx-tools/appkit-mastra";
import { closeCache, createCache } from "@dbx-tools/cache";
import type { PresentationFileSource, PresentationRuntime } from "@dbx-tools/presentation";
import { USER_ID_HEADER } from "@dbx-tools/shared-core";
import {
  PRESENTATION_BASE_PATH,
  PRESENTATION_NATIVE_ROUTES,
  PRESENTATION_PLUGIN_NAME,
  PRESENTATION_ROUTES,
  PresentationClientConfigSchema,
  PresentationFileFormatSchema,
  PresentationNativeCatalogSchema,
  PresentationNativeToolsSchema,
  PresentationOpenLinkSchema,
  PresentationOpenSchema,
  presentationNativeDeckPath,
  presentationPageUrl,
} from "@dbx-tools/shared-presentation";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { standardSchemaToJSONSchema } from "@mastra/core/schema";
import { createTool, type Tool } from "@mastra/core/tools";
import { MCPClient, type ProgressHandler, type SerializableMCPToolDefinition } from "@mastra/mcp";
import {
  PRESENTATION_CONFIG_SCHEMA,
  resolvePresentationPluginOptions,
  type PresentationSerializedPluginConfig,
  type ResolvedPresentationPluginOptions,
} from "./config.ts";
import { startPresentationNativeServer, type PresentationNativeServer } from "./native-server.ts";

/** Host configuration for native per-user presentation collections. */
export type PresentationPluginConfig = PresentationSerializedPluginConfig & {
  /** Native CLI/editor settings and the authored default deck. */
  readonly source?: PresentationFileSource;
  /** In-app page hosting the reusable presentation surface. */
  readonly pagePath?: string;
  /** Optional authored deck seeded once into each native user home. */
  readonly seedDirectory?: string;
};

const NATIVE_SERVER_KEY = "dbx-slides";
type NativeToolset = NonNullable<Awaited<ReturnType<MCPClient["listToolsets"]>>[string]>;

/** Mount saved presentations and expose native MCP tools through AppKit. */
export class PresentationPlugin extends Plugin<PresentationPluginConfig> implements ToolProvider {
  static manifest = {
    name: PRESENTATION_PLUGIN_NAME,
    displayName: "Presentations",
    description: "Native presentation authoring tools, saved-deck viewing, and export.",
    stability: "beta",
    resources: { required: [], optional: [] },
    config: { schema: PRESENTATION_CONFIG_SCHEMA },
  } satisfies PluginManifest<"presentation">;

  private schemaClient: MCPClient | undefined;
  private nativeServer: PresentationNativeServer | undefined;
  private nativeTools: NativeToolset = {};
  private nativeDefinitions: Record<string, SerializableMCPToolDefinition> = {};
  private resolved: ResolvedPresentationPluginOptions | undefined;
  private readonly startup = new AbortController();
  private readonly selections = createCache({ maxEntries: 256, useClone: false });
  private readonly progressSinks = new Map<
    Parameters<ProgressHandler>[0]["progressToken"],
    NonNullable<AgentToolExecutionContext["writeProgress"]>
  >();
  private readonly reportProgress: ProgressHandler = (progress) => {
    const sink = this.progressSinks.get(progress.progressToken);
    if (!sink) return;
    void sink({
      type: "tool_status",
      status: "running",
      message: progress.message ?? "Updating presentation",
      data: progress,
    }).catch(() => undefined);
  };

  override async setup(): Promise<void> {
    const source = this.requireSource();
    presentationPageUrl(basename(source.deckDirectory), "edit", this.config.pagePath);
    this.resolved = resolvePresentationPluginOptions(this.config, source);
    try {
      this.nativeServer = await startPresentationNativeServer({
        externalUrl: this.resolved.nativeServerUrl,
        storageRoot: this.resolved.storageRoot,
        seedDirectory: this.config.seedDirectory ?? source.deckDirectory,
        source,
      });
      const catalog = PresentationNativeToolsSchema.parse(
        await this.nativeJson(PRESENTATION_NATIVE_ROUTES.tools),
      );
      const defaultId = basename(source.deckDirectory);
      this.schemaClient = this.mcpClient(defaultId, "schema-discovery");
      this.nativeDefinitions = Object.fromEntries(
        catalog.tools.map((tool) => [
          tool.name,
          {
            ...tool,
            server: { name: NATIVE_SERVER_KEY, version: String(catalog.protocolVersion) },
          } satisfies SerializableMCPToolDefinition,
        ]),
      );
      const discovered: NativeToolset = Object.fromEntries(
        await Promise.all(
          Object.entries(this.nativeDefinitions).map(async ([name, definition]) => [
            name,
            await this.schemaClient!.toolFromDefinition({
              serverName: NATIVE_SERVER_KEY,
              definition,
            }),
          ]),
        ),
      );
      for (const tool of Object.values(discovered)) {
        tool.mcp = {
          ...tool.mcp,
          _meta: { ...tool.mcp?._meta, [STREAMING_TOOL_META_KEY]: true },
        };
      }
      this.nativeTools = {
        ...Object.fromEntries(
          Object.entries(discovered).map(([name, tool]) => [
            name,
            this.scopedNativeTool(name, tool),
          ]),
        ),
        presentation_open: this.openTool(),
      };
    } catch (error) {
      await this.shutdown();
      throw error;
    }
  }

  /** AppKit owns shutdown; an attached external native server remains running. */
  async shutdown(): Promise<void> {
    this.startup.abort();
    const server = this.nativeServer;
    this.nativeServer = undefined;
    try {
      await this.schemaClient?.disconnect();
      await server?.close();
    } finally {
      this.schemaClient = undefined;
      this.nativeTools = {};
      this.nativeDefinitions = {};
      this.resolved = undefined;
      this.progressSinks.clear();
      await closeCache(this.selections);
    }
  }

  override clientConfig() {
    return PresentationClientConfigSchema.parse({
      basePath: PRESENTATION_BASE_PATH,
      defaultPresentationId: basename(this.requireSource().deckDirectory),
    });
  }

  /** Native Mastra tools for hosts that already compose a tool record directly. */
  override exports() {
    return { tools: (): MastraTools => ({ ...this.nativeTools }) };
  }

  /** Adapt native schemas and metadata without maintaining a second action catalog. */
  getAgentTools(): AgentToolDefinition[] {
    return Object.entries(this.nativeTools).map(([name, value]) => {
      const tool = value as Tool;
      const readOnly = tool.mcp?.annotations?.readOnlyHint === true;
      return {
        name,
        description: tool.description,
        parameters: tool.inputSchema
          ? standardSchemaToJSONSchema(tool.inputSchema, { io: "input" })
          : { type: "object", properties: {}, additionalProperties: false },
        annotations: {
          ...(readOnly ? { effect: "read" as const } : {}),
          idempotent: tool.mcp?.annotations?.idempotentHint,
          requiresUserContext: true,
        },
        ...(tool.mcp ? { mcp: tool.mcp } : {}),
      };
    });
  }

  /** Execute one native tool through the selected deck and trusted AppKit identity. */
  async executeAgentTool(
    name: string,
    args: unknown,
    signal?: AbortSignal,
    context?: AgentToolExecutionContext,
  ): Promise<unknown> {
    const identity = context?.resourceId ?? getCurrentActorId();
    if (!identity) throw new Error("Presentation tools require an authorized caller identity.");
    const definition = this.nativeDefinitions[name];
    if (!definition) {
      const local = this.nativeTools[name];
      if (!local?.execute) throw new Error("Presentation tool not found.");
      return local.execute(args, this.executionContext(identity, context?.threadId, signal));
    }
    signal?.throwIfAborted();
    const key = this.selectionKey(identity, context?.threadId);
    const selected = key ? await this.selections.get<string>(key) : undefined;
    const deckId = selected ?? basename(this.requireSource().deckDirectory);
    const progressToken = randomUUID();
    if (context?.writeProgress) this.progressSinks.set(progressToken, context.writeProgress);
    const client = this.mcpClient(deckId, `call-${progressToken}`, identity);
    try {
      const tool = await client.toolFromDefinition({ serverName: NATIVE_SERVER_KEY, definition });
      await client.progress.onUpdate(NATIVE_SERVER_KEY, this.reportProgress);
      if (!tool.execute) throw new Error("Presentation tool is not executable.");
      return await tool.execute(
        args,
        this.executionContext(identity, context?.threadId, signal, progressToken),
      );
    } finally {
      this.progressSinks.delete(progressToken);
      await client.disconnect();
    }
  }

  override injectRoutes(router: IAppRouter): void {
    this.route(router, {
      name: "saved-presentations",
      method: "get",
      path: PRESENTATION_ROUTES.saved,
      handler: async (req, res) => {
        const signal = responseAbortSignal(res);
        const catalog = await this.catalog(this.resolveUserId(req), signal);
        if (signal.aborted) return;
        res.setHeader("Cache-Control", "no-store");
        res.json(catalog.decks.map(({ urls: _urls, ...deck }) => deck));
      },
    });
    this.route(router, {
      name: "saved-presentation-file",
      method: "get",
      path: PRESENTATION_ROUTES.file,
      handler: async (req, res) => {
        const signal = responseAbortSignal(res);
        const identity = this.resolveUserId(req);
        const id = Array.isArray(req.params.id) ? req.params.id[0]! : req.params.id;
        const format = PresentationFileFormatSchema.safeParse(req.params.format);
        const saved = format.success
          ? (await this.catalog(identity, signal)).decks.find((entry) => entry.id === id)
          : undefined;
        if (!saved || !format.success) {
          res.status(404).json({ error: "Saved presentation not found." });
          return;
        }
        const route = `${presentationNativeDeckPath(saved.id)}${
          format.data === "html" ? PRESENTATION_NATIVE_ROUTES.html : PRESENTATION_NATIVE_ROUTES.pdf
        }`;
        const upstream = await this.nativeFetch(route, identity, { signal });
        if (!upstream.ok) {
          res.status(upstream.status).json({
            error: `Could not export this presentation as ${format.data.toUpperCase()}.`,
          });
          return;
        }
        for (const header of [
          "cache-control",
          "content-disposition",
          "content-security-policy",
          "content-type",
          "x-content-type-options",
          "x-dbx-slides-revision",
        ]) {
          const value = upstream.headers.get(header);
          if (value) res.setHeader(header, value);
        }
        res.send(Buffer.from(await upstream.arrayBuffer()));
      },
    });
  }

  private openTool() {
    return createTool({
      id: "presentation_open",
      description: PresentationOpenSchema.description!,
      inputSchema: PresentationOpenSchema,
      mcp: { annotations: { readOnlyHint: true } },
      execute: async ({ id, mode }, context) => {
        const identity = context?.requestContext?.get(MASTRA_RESOURCE_ID_KEY);
        if (typeof identity !== "string" || !identity) {
          throw new Error("Presentation tools require an authorized caller identity.");
        }
        context?.abortSignal?.throwIfAborted();
        const saved = (await this.catalog(identity, context?.abortSignal)).decks.find(
          (entry) => entry.id === id,
        );
        if (!saved) throw new Error("Saved presentation not found.");
        const result = PresentationOpenLinkSchema.parse({
          presentation: { id: saved.id, revision: saved.revision },
          title: saved.title,
          mode,
          href: presentationPageUrl(saved.id, mode, this.config.pagePath),
        });
        const key = this.selectionKey(identity, context?.requestContext?.get(MASTRA_THREAD_ID_KEY));
        if (mode === "edit" && key) await this.selections.set(key, saved.id);
        return {
          content: [
            {
              type: "text" as const,
              text: `Opened ${saved.title}. [Open presentation](${result.href})`,
            },
          ],
          structuredContent: result,
        };
      },
    });
  }

  private scopedNativeTool(name: string, native: Tool): Tool {
    return createTool({
      id: native.id,
      description: native.description,
      inputSchema: native.inputSchema,
      ...(native.outputSchema ? { outputSchema: native.outputSchema } : {}),
      ...(native.mcp ? { mcp: native.mcp } : {}),
      execute: async (args, context) => {
        const resourceId = context?.requestContext?.get(MASTRA_RESOURCE_ID_KEY);
        const threadId = context?.requestContext?.get(MASTRA_THREAD_ID_KEY);
        return this.executeAgentTool(name, args, context?.abortSignal, {
          ...(typeof resourceId === "string" ? { resourceId } : {}),
          ...(typeof threadId === "string" ? { threadId } : {}),
        });
      },
    });
  }

  private executionContext(
    identity: string,
    threadId: string | undefined,
    signal?: AbortSignal,
    runId: string = randomUUID(),
  ) {
    const requestContext = new RequestContext<unknown>([[MASTRA_RESOURCE_ID_KEY, identity]]);
    if (threadId) requestContext.set(MASTRA_THREAD_ID_KEY, threadId);
    return {
      requestContext,
      abortSignal: signal ? AbortSignal.any([signal, this.startup.signal]) : this.startup.signal,
      runId,
    };
  }

  private mcpClient(deckId: string, suffix: string, identity?: string): MCPClient {
    const url = new URL(
      `${presentationNativeDeckPath(deckId)}${PRESENTATION_NATIVE_ROUTES.mcp}`,
      this.requireNativeUrl(),
    );
    return new MCPClient({
      id: `presentation-${suffix}`,
      registerProcessHooks: false,
      timeout: this.requireSource().timeoutMs ?? 180_000,
      servers: {
        [NATIVE_SERVER_KEY]: {
          url,
          protocolVersion: "2026-07-28",
          allowedHosts: [url.host],
          ...(identity ? { requestInit: { headers: { [USER_ID_HEADER]: identity } } } : {}),
          forwardInstructions: true,
          requireToolApproval: false,
          enableProgressTracking: true,
        },
      },
    });
  }

  private async catalog(identity: string, signal?: AbortSignal) {
    return PresentationNativeCatalogSchema.parse(
      await this.nativeJson(PRESENTATION_NATIVE_ROUTES.listing, identity, signal),
    );
  }

  private async nativeJson(route: string, identity?: string, signal?: AbortSignal) {
    const response = await this.nativeFetch(route, identity, { signal });
    if (!response.ok) {
      throw new Error(`dbx-slides request failed with ${response.status}.`);
    }
    return response.json();
  }

  private nativeFetch(route: string, identity?: string, init: RequestInit = {}): Promise<Response> {
    const headers = new Headers(init.headers);
    if (identity) headers.set(USER_ID_HEADER, identity);
    return fetch(new URL(route, this.requireNativeUrl()), { ...init, headers });
  }

  private selectionKey(identity: string, threadId: unknown): string | undefined {
    return typeof threadId === "string" && threadId
      ? JSON.stringify([identity, threadId])
      : undefined;
  }

  private requireSource(): PresentationFileSource {
    if (!this.config.source) {
      throw new Error("Presentation plugin requires a configured native collection.");
    }
    return this.config.source;
  }

  private requireNativeUrl(): URL {
    if (!this.nativeServer) throw new Error("Presentation plugin setup has not completed.");
    return this.nativeServer.url;
  }
}

/** Register the reusable presentation plugin with native AppKit composition. */
export const presentation = toPlugin(PresentationPlugin);

/** Reuse AppKit Mastra's filesystem adapter for presentation workflow workspaces. */
export function presentationWorkflowFilesystem(
  runtime: PresentationRuntime,
): MastraFileSystemAdapter {
  return filesystems(runtime.files, {
    id: `presentation-${runtime.namespace}`,
    name: "PresentationFileSystem",
    displayName: "Presentation files",
    description: "Authorized presentation content and artifacts",
  });
}
