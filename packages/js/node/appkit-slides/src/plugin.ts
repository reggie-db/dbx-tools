/** Thin AppKit boundary for an external slides service. */
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  ConfigurationError,
  defineManifest,
  lakebase,
  server,
  toPlugin,
  type BasePluginConfig,
  type IAppRouter,
} from "@databricks/appkit";
import { defineTool, type ToolRegistry, type ToolkitOptions } from "@databricks/appkit/beta";
import {
  ToolRegistryPlugin,
  toolkitEntries,
  type AgentToolExecutionContext,
  lakebaseCredentials,
  requestUserId,
  requestUserEmail,
} from "@dbx-tools/appkit";
import type { ChildProcessResult } from "@dbx-tools/core";
import { ACCESS_TOKEN_HEADER } from "@dbx-tools/shared-core";
import {
  SLIDES_BASE_PATH,
  SLIDES_PLUGIN_NAME,
  SLIDES_ROUTES,
  SLIDES_HOST_PATH,
  SLIDES_USER_HEADER,
  SLIDES_LOCAL_USER,
  SlidesClientConfigSchema,
  SlidesDeckSelectionSchema,
  SlidesActionSelectionSchema,
  SlidesActionCallSchema,
  SlidesActionCapabilitySchema,
  slidesServiceActionUrl,
  slidesServiceDocumentUrl,
  SlidesSidecarOptionsSchema,
  type SlidesSidecarOptions,
  slidesMcpTargetUrl,
  slidesServiceDeckListUrl,
} from "@dbx-tools/shared-slides";
import getPort from "get-port";
import ProxyModule from "http-proxy-3";

import { provisionSlidesRelease } from "./_install.ts";
import { createSlidesSidecar } from "./_runtime.ts";

type CredentialApp = Parameters<typeof lakebaseCredentials.createConnectionEndpoint>[0];

/** Host configuration for the external slides application. */
export interface SlidesPluginConfig extends BasePluginConfig {
  /** Browser-reachable slides URL; managed mode otherwise uses its local listener. */
  readonly serviceUrl?: URL;
  /** Start dbx-slides on demand and stop its process tree with the AppKit application. */
  readonly sidecar?: SlidesSidecarOptions;
  /** Slides selected when the browser route does not specify one. */
  readonly defaultDeckId?: string;
  /** Optional native Streamable HTTP MCP endpoint; disabled unless explicitly configured. */
  readonly mcpUrl?: URL | false;
  /** Automatically offer native HTTP action tools to agents in managed mode; false disables them. */
  readonly agentTools?: boolean | "auto";
}

/** Publish iframe configuration and forward native HTTP and MCP traffic without rebuilding it. */
export class SlidesPlugin extends ToolRegistryPlugin<SlidesPluginConfig> {
  static manifest = defineManifest<"slides">({
    name: SLIDES_PLUGIN_NAME,
    displayName: "Slides",
    description: "Iframe and protocol passthrough for an external slides host.",
    stability: "beta",
    resources: { required: [], optional: [] },
  });

  private readonly proxy = ProxyModule.createProxyServer({
    changeOrigin: true,
  });
  private serviceUrl?: URL;
  private readonly advertisedUrl?: URL;
  private readonly sidecar: ReturnType<typeof SlidesSidecarOptionsSchema.parse> | undefined;
  private readonly managed: boolean;
  private readonly startupAbort = new AbortController();
  private connectionEndpoint?: ReturnType<typeof lakebaseCredentials.createConnectionEndpoint>;
  private preparationFailed = false;
  private starting?: Promise<void>;
  private child?: ChildProcessResult;
  private closed = false;
  private stopping?: Promise<void>;

  constructor(config: SlidesPluginConfig = {}) {
    super(config);
    this.managed = !config.serviceUrl || config.sidecar !== undefined;
    this.sidecar = config.sidecar ? SlidesSidecarOptionsSchema.parse(config.sidecar) : undefined;
    this.advertisedUrl = config.serviceUrl ? new URL(config.serviceUrl) : undefined;
    this.serviceUrl = this.advertisedUrl;
  }

  protected get toolRegistry(): ToolRegistry {
    if (this.config.agentTools === false || (this.config.agentTools !== true && !this.managed)) {
      return {};
    }
    return {
      list_decks: defineTool({
        description:
          "List the current user's slides decks. Use these decks, not workspace files or uploaded attachments, for presentation requests.",
        schema: SlidesDeckSelectionSchema,
        annotations: { effect: "read" },
        execute: async () => {
          throw new Error("Slides tools require an application execution context.");
        },
      }),
      read_deck: defineTool({
        description:
          "Read a user's complete slides deck document (manifest, slides, content, and current revision) from the same native editor storage. Use list_decks first to select its id; use this instead of workspace file tools. Read before editing and after revision conflicts.",
        schema: SlidesDeckSelectionSchema,
        annotations: { effect: "read" },
        execute: async () => {
          throw new Error("Slides tools require an application execution context.");
        },
      }),
      action_contract: defineTool({
        description:
          "Read the native slides action's input/output schema and capabilities before calling it. Use read_deck for current content and revision. Shorten/rewrite decks with slide.update, slide.skip, text.replaceAll, or slide.remove. The response reports whether this server implements the action; do not invoke unimplemented actions.",
        schema: SlidesActionSelectionSchema,
        annotations: { effect: "read" },
        execute: async () => {
          throw new Error("Slides tools require an application execution context.");
        },
      }),
      read_action: defineTool({
        description:
          "Invoke a read-only native slides action using its action_contract schema. Reads the same user-owned decks as the slides iframe.",
        schema: SlidesActionCallSchema,
        annotations: { effect: "read" },
        execute: async () => {
          throw new Error("Slides tools require an application execution context.");
        },
      }),
      write_action: defineTool({
        description:
          "Change a user-owned slides deck through a native action, after reading action_contract and the current revision. Requires approval; the native service validates inputs and revision conflicts. Never guess baseRevision.",
        schema: SlidesActionCallSchema,
        annotations: { effect: "destructive" },
        execute: async () => {
          throw new Error("Slides tools require an application execution context.");
        },
      }),
    };
  }

  /** Native toolkit markers let agent hosts inherit these tools without a second MCP process. */
  toolkit(options?: ToolkitOptions) {
    const entries = toolkitEntries.entries(SLIDES_PLUGIN_NAME, this.getAgentTools(), options);
    for (const entry of Object.values(entries)) entry.autoInheritable = true;
    return entries;
  }

  /** Dispatch against the same native storage and trusted user identity as the iframe. */
  override async executeAgentTool(
    name: string,
    args: unknown,
    signal?: AbortSignal,
    context?: AgentToolExecutionContext,
  ): Promise<unknown> {
    if (!Object.hasOwn(this.toolRegistry, name)) {
      throw new Error("Unknown or disabled slides tool.");
    }
    if (context?.applicationUserId === undefined) {
      throw new Error("Slides tools require the application's request identity.");
    }
    signal?.throwIfAborted();
    const selection =
      name === "list_decks" || name === "read_deck"
        ? { action: "deck.list", ...SlidesDeckSelectionSchema.parse(args) }
        : name === "action_contract"
          ? SlidesActionSelectionSchema.parse(args)
          : SlidesActionCallSchema.parse(args);
    await this.ensureStarted();
    const action = selection.action;
    const url =
      name === "read_deck"
        ? slidesServiceDocumentUrl(this.target(), selection.deckId ?? this.config.defaultDeckId)
        : slidesServiceActionUrl(
            this.target(),
            action,
            selection.deckId ?? this.config.defaultDeckId,
          );
    const headers = {
      origin: this.target().origin,
      [SLIDES_USER_HEADER]: context.applicationUserId ?? SLIDES_LOCAL_USER,
      "content-type": "application/json",
    };
    const request = async (method: "GET" | "POST", input?: unknown) => {
      const response = await fetch(url, {
        method,
        headers,
        redirect: "error",
        signal: AbortSignal.any([this.startupAbort.signal, ...(signal ? [signal] : [])]),
        ...(method === "POST" ? { body: JSON.stringify(input) } : {}),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`Native slides action failed (${response.status}).`);
      }
      return response.json();
    };
    if (name === "list_decks") return request("POST", {});
    if (name === "read_deck") return request("GET");
    const contract = SlidesActionCapabilitySchema.parse(await request("GET"));
    if (name === "action_contract") return contract;
    if (!contract.implemented) throw new Error("This native slides action is not implemented.");
    if (name === "read_action" && contract.mutates) {
      throw new Error("Mutating slides actions require write_action and approval.");
    }
    return request("POST", SlidesActionCallSchema.parse(args).input);
  }

  override async setup(): Promise<void> {
    if (!this.managed) return;
    // The native ready event is the first point at which every plugin's pool
    // exists. Register the route then, but never start a credential-consuming
    // child until a request arrives on the listening AppKit server.
    const context = this.context;
    if (!context) throw new ConfigurationError("Managed slides require AppKit context.");
    context.onLifecycle("setup:complete", () => {
      if (this.closed) return;
      try {
        const nativeLakebase = lakebase();
        if (!(context.getPlugins().get(nativeLakebase.name) instanceof nativeLakebase.plugin)) {
          return;
        }
        // Native instance checks establish these owner-derived service exports.
        const api = context.getServiceApi() as unknown as CredentialApp | undefined;
        if (!api) {
          throw new ConfigurationError("Managed slides require native service exports.");
        }
        this.connectionEndpoint = lakebaseCredentials.createConnectionEndpoint(api, {
          consumerId: SLIDES_PLUGIN_NAME,
        });
      } catch {
        this.preparationFailed = true;
        this.connectionEndpoint = undefined;
      }
    });
    this.serviceUrl = new URL(
      `http://127.0.0.1:${await getPort({ host: "127.0.0.1", reserve: true })}${SLIDES_HOST_PATH}/`,
    );
    // Native AppKit constructs every plugin synchronously before awaiting
    // setup promises. After port allocation, descriptor checks can reject
    // even when no server exists to invoke injectRoutes later.
    for (const required of [server()]) {
      if (!(context.getPlugins().get(required.name) instanceof required.plugin)) {
        throw new ConfigurationError("Managed slides require a native server plugin.");
      }
    }
  }

  override clientConfig() {
    return SlidesClientConfigSchema.parse({
      serviceUrl: this.advertisedUrl?.toString() ?? `${SLIDES_HOST_PATH}/`,
      basePath: SLIDES_BASE_PATH,
      defaultDeckId: this.config.defaultDeckId,
    });
  }

  override injectRoutes(router: IAppRouter): void {
    if (this.managed && this.preparationFailed) {
      throw new ConfigurationError(
        "Managed slides could not configure native Lakebase credentials.",
      );
    }
    this.route(router, {
      name: "slides-decks",
      method: "post",
      path: SLIDES_ROUTES.decks,
      skipBodyParsing: true,
      handler: (request, response) =>
        this.forward(
          request,
          response,
          slidesServiceDeckListUrl(this.target(), this.config.defaultDeckId),
          this.managed ? undefined : { origin: this.target().origin },
        ),
    });

    if (this.managed) {
      this.skipBodyParsingUnder(SLIDES_ROUTES.host);
      router.use(SLIDES_ROUTES.host, (request, response, next) => {
        const path = new URL(request.url, this.target());
        const target = new URL(this.target());
        target.pathname += path.pathname.replace(/^\/+/, "");
        target.search = path.search;
        // Express 4 needs an explicit rejection handler for middleware promises.
        void this.forward(request, response, target).catch(next);
      });
    }

    if (!this.config.mcpUrl) return;
    const target = this.config.mcpUrl;
    for (const method of ["get", "post", "delete"] as const) {
      this.route(router, {
        name: `slides-mcp-${method}`,
        method,
        path: SLIDES_ROUTES.mcp,
        skipBodyParsing: true,
        handler: (request, response) =>
          this.forward(request, response, slidesMcpTargetUrl(target, request.url)),
      });
    }
  }

  override abortActiveOperations(): void {
    super.abortActiveOperations();
    this.startupAbort.abort();
    this.connectionEndpoint?.revoke();
  }

  /** Stop startup, revoke broker access, and let core terminate the process tree. */
  shutdown(): Promise<void> {
    return (this.stopping ??= this.stop());
  }

  private async stop(): Promise<void> {
    this.closed = true;
    this.abortActiveOperations();
    await this.starting?.catch(() => undefined);
    await this.child?.shutdown();
    this.child = undefined;
    this.connectionEndpoint = undefined;
    await new Promise<void>((resolve) => this.proxy.close(() => resolve()));
  }

  private target(): URL {
    if (!this.serviceUrl) throw new ConfigurationError("Slides sidecar is not configured.");
    return this.serviceUrl;
  }

  private async ensureStarted(): Promise<void> {
    if (this.closed || this.startupAbort.signal.aborted) {
      throw new Error("Slides service is shutting down.");
    }
    if (!this.managed) return;
    this.starting ??= this.startSidecar().catch(() => {
      this.starting = undefined;
      throw new Error("Slides service unavailable.");
    });
    await this.starting;
  }

  private async startSidecar(): Promise<void> {
    if (this.preparationFailed || !this.managed) {
      throw new Error("Slides storage is not configured.");
    }
    const config = this.sidecar
      ? this.sidecar
      : await provisionSlidesRelease(this.startupAbort.signal).then((installed) => ({
          cwd: installed.cwd,
          task: installed.task,
          args: ["--deck", installed.deck],
        }));
    const { child } = await createSlidesSidecar({
      config,
      serviceUrl: this.target(),
      ...(this.connectionEndpoint
        ? {
            connectionEndpoint: this.connectionEndpoint.getUrl(),
            bearerToken: this.connectionEndpoint.bearerToken,
          }
        : {}),
      signal: this.startupAbort.signal,
    });
    if (this.closed) {
      await child.shutdown();
      throw new Error("Slides service is shutting down.");
    }
    this.child = child;
    // A failed child can be started again by the next request, using the same
    // captured native provider. Consume both exit and spawn-error completions.
    void child.then(
      () => this.childExited(child),
      () => this.childExited(child),
    );
  }

  private childExited(child: ChildProcessResult): void {
    if (this.child !== child) return;
    this.child = undefined;
    this.starting = undefined;
  }

  private async forward(
    request: IncomingMessage,
    response: ServerResponse,
    target: URL,
    headers?: Record<string, string>,
  ): Promise<void> {
    if (this.managed) {
      // Preserve same-origin checks before changing Origin for the loopback host.
      const origin = request.headers.origin;
      if (
        origin !== undefined &&
        (typeof origin !== "string" ||
          !URL.canParse(origin) ||
          new URL(origin).host !== request.headers.host)
      ) {
        response.statusCode = 403;
        response.setHeader("Cache-Control", "no-store");
        response.end("Same-origin requests only.");
        return;
      }
      const identityRequest = {
        header: (name: string) => {
          const value = request.headers[name];
          return typeof value === "string" ? value : undefined;
        },
      };
      const user =
        requestUserId(identityRequest) ?? requestUserEmail(identityRequest) ?? SLIDES_LOCAL_USER;
      // The child needs only its app-owned database broker credential and a
      // trusted display/storage identity, never platform OAuth or host cookies.
      for (const name of Object.keys(request.headers)) {
        if (
          name === "authorization" ||
          name === "cookie" ||
          name === ACCESS_TOKEN_HEADER ||
          name.startsWith("x-forwarded-") ||
          name === SLIDES_USER_HEADER
        ) {
          delete request.headers[name];
        }
      }
      headers = { origin: this.target().origin, [SLIDES_USER_HEADER]: user };
    }
    try {
      await this.ensureStarted();
    } catch {
      if (!response.headersSent) {
        response.statusCode = 503;
        response.setHeader("Cache-Control", "no-store");
      }
      if (!response.writableEnded) response.end("Slides service unavailable.");
      return;
    }
    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = (): void => {
        if (settled) return;
        settled = true;
        response.off("finish", finish);
        response.off("close", finish);
        resolve();
      };
      response.once("finish", finish);
      response.once("close", finish);
      this.proxy.web(
        request,
        response,
        {
          target,
          ignorePath: true,
          changeOrigin: true,
          ...(headers ? { headers } : {}),
        },
        () => {
          if (!response.headersSent) {
            response.statusCode = 502;
            response.setHeader("content-type", "text/plain; charset=utf-8");
          }
          if (!response.writableEnded) response.end("Slides service unavailable.");
          finish();
        },
      );
    });
  }
}

/** Register the external slides boundary with native AppKit composition. */
export const slides = toPlugin(SlidesPlugin);
