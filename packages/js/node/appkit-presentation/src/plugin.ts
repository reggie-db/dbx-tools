/** AppKit presentation hosting and native MCP tool discovery. */
import {
  defineManifest,
  getCurrentActorId,
  getExecutionContext,
  Plugin,
  toPlugin,
  type BasePluginConfig,
  type IAppRouter,
} from "@databricks/appkit";
import type { AgentToolDefinition, ToolProvider } from "@databricks/appkit/beta";
import { instance, requestUserId, responseAbortSignal, STREAMING_TOOL_META_KEY, type AgentToolExecutionContext, type HeaderBearing } from "@dbx-tools/appkit";
import { attributedUserId, filesystems, mastra, type MastraFileSystemAdapter, type MastraTools } from "@dbx-tools/appkit-mastra";
import { closeCache, createCache } from "@dbx-tools/cache";
import { spawn, type ChildProcessResult } from "@dbx-tools/core";
import {
  createPresentationFiles,
  type PresentationFileSource,
  type PresentationRuntime,
} from "@dbx-tools/presentation";
import {
  PRESENTATION_BASE_PATH,
  PRESENTATION_PLUGIN_NAME,
  PRESENTATION_ROUTES,
  PresentationClientConfigSchema,
  PresentationFileFormatSchema,
  PresentationOpenLinkSchema,
  PresentationOpenSchema,
  presentationPageUrl,
} from "@dbx-tools/shared-presentation";
import { poll } from "@dbx-tools/shared-core";
import { MASTRA_RESOURCE_ID_KEY, MASTRA_THREAD_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { standardSchemaToJSONSchema } from "@mastra/core/schema";
import { createTool, type Tool } from "@mastra/core/tools";
import { MCPClient, type MastraMCPServerDefinition, type ProgressHandler } from "@mastra/mcp";
import { randomUUID } from "node:crypto";
import { access, cp, mkdir } from "node:fs/promises";
import { dirname, basename, resolve } from "node:path";
import getPort from "get-port";

/** Host configuration for one authenticated native presentation collection. */
export interface PresentationPluginConfig extends BasePluginConfig {
  /** Native CLI and collection. All authorized app callers share this configured collection. */
  readonly source?: PresentationFileSource;
  /** Native MCP connection; supply its Streamable HTTP URL to connect an existing Turboslide host. */
  readonly mcp?: Extract<MastraMCPServerDefinition, { url: URL }>;
  /** In-app page hosting the reusable viewer. */
  readonly pagePath?: string;
  /** Optional authored deck copied only if the configured default deck does not exist. */
  readonly seedDirectory?: string;
}

const NATIVE_SERVER_KEY = "turboslide";

/** Mount saved presentations and expose the complete native MCP through AppKit tools. */
export class PresentationPlugin extends Plugin<PresentationPluginConfig> implements ToolProvider {
  static manifest = defineManifest<"presentation">({
    name: PRESENTATION_PLUGIN_NAME,
    displayName: "Presentations",
    description: "Native presentation authoring tools, saved-deck viewing, and PDF export.",
    stability: "beta",
    resources: { required: [], optional: [] },
  });

  private client: MCPClient | undefined;
  private nativeTools: Awaited<ReturnType<MCPClient["listToolsets"]>>[string] = {};
  private nativeDefinitions: Awaited<ReturnType<MCPClient["listToolDefinitions"]>>[string] = {};
  private connection: PresentationPluginConfig["mcp"];
  private savedFiles: ReturnType<typeof createPresentationFiles> | undefined;
  private sidecar: ChildProcessResult | undefined;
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
    if (this.config.seedDirectory) {
      try {
        await access(resolve(source.deckDirectory, "deck.json"));
      } catch {
        await mkdir(dirname(source.deckDirectory), { recursive: true });
        await cp(this.config.seedDirectory, source.deckDirectory, {
          recursive: true,
          force: false,
          errorOnExist: true,
        });
      }
    }
    this.savedFiles = createPresentationFiles(source);
    try {
      if (!this.config.mcp && !source.projectDirectory) {
        throw new Error("Presentations require a native streaming MCP URL or a Turboslide project directory.");
      }
      const connection = this.config.mcp ?? await this.startStudio(source);
      if (!connection.url) throw new Error("Presentations require a native Streamable HTTP MCP endpoint.");
      this.connection = {
        ...connection,
        protocolVersion: connection.protocolVersion ?? "legacy",
        forwardInstructions: true,
        requireToolApproval: false,
        enableProgressTracking: true,
        timeout: source.timeoutMs ?? 180_000,
      };
      this.client = new MCPClient({
        id: `presentation-${source.deckDirectory}`,
        registerProcessHooks: false,
        timeout: source.timeoutMs ?? 180_000,
        servers: {
          [NATIVE_SERVER_KEY]: this.connection,
        },
      });
      const definitions = (await this.client.listToolDefinitions())[NATIVE_SERVER_KEY];
      if (!definitions || Object.keys(definitions).length === 0) {
        throw new Error("The presentation MCP did not advertise any tools.");
      }
      this.nativeDefinitions = definitions;
      const native = Object.fromEntries(await Promise.all(
        Object.entries(definitions).map(async ([name, definition]) => [
          name,
          await this.client!.toolFromDefinition({ serverName: NATIVE_SERVER_KEY, definition }),
        ] as const),
      ));
      for (const tool of Object.values(native)) {
        tool.mcp = {
          ...tool.mcp,
          _meta: { ...tool.mcp?._meta, [STREAMING_TOOL_META_KEY]: true },
        };
      }
      await this.client.progress.onUpdate(NATIVE_SERVER_KEY, this.reportProgress);
      this.nativeTools = { ...native, presentation_open: this.openTool() };
      const host = instance(this.context, mastra)?.exports();
      const proxy = this.client.toMCPServerProxies()[NATIVE_SERVER_KEY];
      if (host && proxy) host.registerMCPServer(PRESENTATION_PLUGIN_NAME, proxy);
    } catch (error) {
      await this.shutdown();
      throw error;
    }
  }

  /** AppKit owns shutdown; the MCP client does not install competing signal handlers. */
  async shutdown(): Promise<void> {
    this.startup.abort();
    try {
      await this.client?.disconnect();
    } finally {
      this.client = undefined;
      this.nativeTools = {};
      this.nativeDefinitions = {};
      this.connection = undefined;
      this.progressSinks.clear();
      const sidecar = this.sidecar;
      this.sidecar = undefined;
      try {
        await closeCache(this.selections);
      } finally {
        await sidecar?.shutdown();
      }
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

  /** Validate and execute through the native tool, retaining request identity and cancellation. */
  async executeAgentTool(
    name: string,
    args: unknown,
    signal?: AbortSignal,
    context?: AgentToolExecutionContext,
  ): Promise<unknown> {
    const identity = context?.resourceId ?? getCurrentActorId();
    if (!identity) throw new Error("Presentation tools require an authorized caller identity.");
    signal?.throwIfAborted();
    let tool = this.nativeTools[name];
    if (!tool?.execute) throw new Error("Presentation tool not found.");
    const progressToken = randomUUID();
    if (context?.writeProgress) this.progressSinks.set(progressToken, context.writeProgress);
    const requestContext = new RequestContext<unknown>([[MASTRA_RESOURCE_ID_KEY, identity]]);
    if (context?.threadId) requestContext.set(MASTRA_THREAD_ID_KEY, context.threadId);
    const execution = {
      requestContext,
      abortSignal: signal ? AbortSignal.any([signal, this.startup.signal]) : this.startup.signal,
      runId: progressToken,
    };
    let selectedClient: MCPClient | undefined;
    try {
      const key = this.selectionKey(identity, context?.threadId);
      const selected = key ? await this.selections.get<string>(key) : undefined;
      const definition = this.nativeDefinitions[name];
      if (selected && definition) {
        const connection = this.connection;
        if (!connection) throw new Error("Presentation plugin setup has not completed.");
        const url = new URL(connection.url);
        url.searchParams.set("deck", selected);
        selectedClient = new MCPClient({
          id: `presentation-call-${progressToken}`,
          registerProcessHooks: false,
          timeout: connection.timeout,
          servers: { [NATIVE_SERVER_KEY]: { ...connection, url } },
        });
        tool = await selectedClient.toolFromDefinition({
          serverName: NATIVE_SERVER_KEY,
          definition,
        });
        await selectedClient.progress.onUpdate(NATIVE_SERVER_KEY, this.reportProgress);
      }
      if (!tool.execute) throw new Error("Presentation tool is not executable.");
      return await tool.execute(args, execution);
    } finally {
      this.progressSinks.delete(progressToken);
      await selectedClient?.disconnect();
    }
  }

  override injectRoutes(router: IAppRouter): void {
    this.route(router, {
      name: "saved-presentations",
      method: "get",
      path: PRESENTATION_ROUTES.saved,
      handler: async (req, res) => {
        presentationScope(req);
        const signal = responseAbortSignal(res);
        try {
          const saved = await this.requireSavedFiles().list(signal);
          if (signal.aborted) return;
          res.setHeader("Cache-Control", "no-store");
          res.json(saved);
        } catch (error) {
          if (signal.aborted) return;
          throw error;
        }
      },
    });
    this.route(router, {
      name: "saved-presentation-file",
      method: "get",
      path: PRESENTATION_ROUTES.file,
      handler: async (req, res) => {
        presentationScope(req);
        const signal = responseAbortSignal(res);
        const id = Array.isArray(req.params.id) ? req.params.id[0]! : req.params.id;
        const format = PresentationFileFormatSchema.safeParse(req.params.format);
        const files = this.requireSavedFiles();
        const saved = format.success ? await files.find(id, signal) : undefined;
        if (!saved || !format.success) {
          res.status(404).json({ error: "Saved presentation not found." });
          return;
        }
        try {
          const contents = await files.render(saved, format.data, signal);
          res.setHeader("Cache-Control", "no-store");
          res.setHeader("Content-Type", format.data === "html" ? "text/html; charset=utf-8" : "application/pdf");
          res.setHeader("Content-Disposition", `${format.data === "html" ? "inline" : "attachment"}; filename="${saved.id}.${format.data}"`);
          res.setHeader("X-Content-Type-Options", "nosniff");
          if (format.data === "html") {
            res.setHeader("Content-Security-Policy", "sandbox allow-scripts allow-downloads");
          }
          res.send(contents);
        } catch {
          if (signal.aborted) return;
          res.status(500).json({ error: `Could not export this presentation as ${format.data.toUpperCase()}.` });
        }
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
        const saved = await this.requireSavedFiles().find(id, context?.abortSignal);
        if (!saved) throw new Error("Saved presentation not found.");
        const result = PresentationOpenLinkSchema.parse({
          presentation: { id: saved.id, revision: saved.revision },
          title: saved.title,
          mode,
          href: presentationPageUrl(saved.id, mode, this.config.pagePath),
        });
        context?.abortSignal?.throwIfAborted();
        const key = this.selectionKey(identity, context?.requestContext?.get(MASTRA_THREAD_ID_KEY));
        if (mode === "edit" && key) await this.selections.set(key, saved.id);
        return {
          content: [{ type: "text" as const, text: `Opened ${saved.title}. [Open presentation](${result.href})` }],
          structuredContent: result,
        };
      },
    });
  }

  private requireSavedFiles(): ReturnType<typeof createPresentationFiles> {
    if (!this.savedFiles) throw new Error("Presentation plugin setup has not completed.");
    return this.savedFiles;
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

  private async startStudio(
    source: PresentationFileSource,
  ): Promise<Extract<MastraMCPServerDefinition, { url: URL }>> {
    const port = await getPort({ host: "127.0.0.1", port: 0 });
    const studio = resolve(source.projectDirectory!, "apps/studio");
    const url = new URL(`http://127.0.0.1:${port}/mcp`);
    url.searchParams.set("deck", basename(source.deckDirectory));
    const sidecar = spawn("node", [
      resolve(studio, "node_modules/vite/bin/vite.js"),
      "dev",
      studio,
      "--config",
      resolve(studio, "vite.config.ts"),
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--strictPort",
    ], {
      cwd: source.projectDirectory,
      stdin: "ignore",
      stdout: "capture",
      stderr: "capture",
      env: {
        ...process.env,
        TURBOSLIDE_PROJECT_DIR: source.projectDirectory,
        ...(source.chromeExecutable ? { TURBOSLIDE_CHROME: source.chromeExecutable } : {}),
      },
    });
    this.sidecar = sidecar;
    const ready = async (): Promise<void> => {
      for await (const listening of poll(async ({ signal }) => {
        let response: Response;
        try {
          response = await fetch(url, {
            headers: { Accept: "application/json, text/event-stream" },
            signal,
          });
        } catch (error) {
          signal.throwIfAborted();
          if (error instanceof TypeError) return false;
          throw error;
        }
        await response.body?.cancel();
        if (response.status === 400 || response.status === 405 || response.ok) return true;
        throw new Error(`Native presentation MCP startup returned HTTP ${response.status}.`);
      }, {
        intervalMs: 100,
        timeoutMs: source.timeoutMs ?? 180_000,
        signal: this.startup.signal,
      })) {
        if (listening) return;
      }
    };
    await Promise.race([
      ready(),
      Promise.resolve(sidecar).then((result) => {
        throw new Error(`Native presentation sidecar exited (${result.exitCode}): ${result.stderr}`);
      }),
    ]);
    return { url, protocolVersion: "legacy" };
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

function presentationScope(request: HeaderBearing): string {
  return attributedUserId(getExecutionContext(), requestUserId(request));
}
