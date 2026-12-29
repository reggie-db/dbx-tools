/** Thin AppKit boundary for an external slides service. */
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import {
  ConfigurationError,
  Plugin,
  defineManifest,
  lakebase,
  server,
  toPlugin,
  type BasePluginConfig,
  type IAppRouter,
} from "@databricks/appkit";
import {
  captureServicePrincipalPool,
  lakebaseCredentials,
  prepareLakebaseSchema,
  requestAuthority,
  requestUserId,
  requestUserEmail,
} from "@dbx-tools/appkit";
import {
  MASTRA_FILE_REFERENCE_PREFIX,
  resolveFileReference,
  type MastraMcpProvider,
} from "@dbx-tools/appkit-mastra";
import { ACCESS_TOKEN_HEADER, isRecord, log, toError } from "@dbx-tools/shared-core";
import {
  SLIDES_BASE_PATH,
  SLIDES_PLUGIN_NAME,
  SLIDES_ROUTES,
  SLIDES_HOST_PATH,
  SLIDES_USER_HEADER,
  SLIDES_LOCAL_USER,
  SLIDES_DECK_ACTIONS,
  SlidesClientConfigSchema,
  slidesMcpTargetUrl,
  slidesServiceActionUrl,
  slidesServiceMcpUrl,
  type SlidesDeckAction,
} from "@dbx-tools/shared-slides";
import type { SlidesServer, StartOptions } from "@dbx-tools/slides";
import ProxyModule from "http-proxy-3";
import { z } from "zod";
import { SlidesCovers, UnknownDeckError } from "./_covers.ts";
import { slidesToolTransform } from "./_payload-transform.ts";

const logger = log.logger("appkit/slides");

type CredentialApp = Parameters<typeof lakebaseCredentials.createConnectionEndpoint>[0];
type SlidesMcpServer = NonNullable<Awaited<ReturnType<MastraMcpProvider["mastraMcpServer"]>>>;

/** Native runtime configuration; AppKit owns listener and credential settings. */
export type SlidesRuntimeOptions = Pick<
  StartOptions,
  "cacheDir" | "startupTimeoutMs" | "shutdownTimeoutMs"
> & {
  /** Native server settings other than host-controlled transport and credentials. */
  readonly options?: Omit<
    NonNullable<StartOptions["options"]>,
    | "port"
    | "basePath"
    | "postgresConnectionUri"
    | "postgresConnectionEndpoint"
    | "postgresConnectionBearerToken"
    | "postgresConnectionBearerTokenFile"
  >;
};

/** Preserve the native service's complete short target/revision/verification guidance. */
export const SLIDES_MCP_INSTRUCTIONS_MAX_LENGTH = 2_048;

const SLIDES_MCP_TIMEOUT_MS = 120_000;

const requireSlidesToolApproval: SlidesMcpServer["requireToolApproval"] = ({ annotations }) =>
  annotations?.readOnlyHint !== true;

/**
 * Reversible deck writes that the native service does not mark `deck-edit`.
 * Keep sharing, publishing, access, template and account tools out of this set.
 */
const REVERSIBLE_DECK_TOOLS: ReadonlySet<string> = new Set([
  "deck_create",
  "deck_copy",
  "deck_restore",
  "deck_set_background",
  "deck_set_html",
  "deck_set_guides",
  "deck_brand_set",
  "deck_set_sections",
]);

// Only these fields accept saved files. Other fields can contain literal references.
const FileCallSchema = z
  .looseObject({
    method: z.literal("tools/call").describe("MCP tool invocation."),
    params: z
      .looseObject({
        name: z.enum(["deck_asset_add", "deck_brand_set"]).describe("Tools that take files."),
        arguments: z.record(z.string(), z.unknown()).describe("Original tool arguments."),
      })
      .describe("Target tool and its original arguments."),
  })
  .describe("MCP calls eligible for saved file expansion.");

/** Supply saved images and font files only on the outgoing request. */
async function expandFileReferences(
  body: string,
  context: Plugin["context"],
  applicationUserId: string | null,
): Promise<string> {
  if (!body.includes(MASTRA_FILE_REFERENCE_PREFIX)) return body;
  const call = FileCallSchema.safeParse(JSON.parse(body));
  if (!call.success) return body;
  const { name, arguments: args } = call.data.params;
  const expand = async (owner: Record<string, unknown>, field: string): Promise<void> => {
    const reference = owner[field];
    if (typeof reference !== "string" || !reference.startsWith(MASTRA_FILE_REFERENCE_PREFIX)) {
      return;
    }
    const file = await resolveFileReference(context, reference, applicationUserId);
    if (!file) {
      throw new Error("Saved file unavailable. Read the brand again for its current files.");
    }
    owner[field] = file;
  };
  const expandSources = async (value: unknown): Promise<void> => {
    if (Array.isArray(value)) {
      await Promise.all(value.map(expandSources));
    } else if (isRecord(value)) {
      await expand(value, "src");
      await Promise.all(Object.values(value).map(expandSources));
    }
  };
  if (name === "deck_asset_add") await expand(args, "file");
  else if (String(args.path).startsWith("/typefaces")) await expandSources(args.value);
  return JSON.stringify(call.data);
}

/** Host configuration for the external slides application. */
export interface SlidesPluginConfig extends BasePluginConfig {
  /** Browser-reachable slides URL; managed mode otherwise uses its local listener. */
  readonly serviceUrl?: URL;
  /** Native lazy runtime settings; installation and lifecycle belong to @dbx-tools/slides. */
  readonly runtime?: SlidesRuntimeOptions;
  /** Slides selected when the browser route does not specify one. */
  readonly defaultDeckId?: string;
  /**
   * Who lists, names, creates, and deletes decks. `host` hides the editor's own file
   * actions so the page owns them through `SlidesDeckPicker`; `native` keeps the editor's
   * File menu. Managed runtimes default to `host`. An external service defaults to `native`
   * and must be started with `--disable-file-actions` before `host` is useful.
   */
  readonly fileActions?: "native" | "host";
  /** Override the native Streamable HTTP MCP endpoint, or disable MCP with false. */
  readonly mcpUrl?: URL | false;
  /** Automatically connect Mastra to the native streaming MCP service; false disables discovery. */
  readonly agentTools?: boolean | "auto";
}

/** Publish iframe configuration and forward native HTTP and MCP traffic without rebuilding it. */
export class SlidesPlugin extends Plugin<SlidesPluginConfig> implements MastraMcpProvider {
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
  private readonly managed: boolean;
  private readonly startupAbort = new AbortController();
  private readonly covers = new SlidesCovers(() => this.cache);
  private connectionEndpoint?: ReturnType<typeof lakebaseCredentials.createConnectionEndpoint>;
  private prepareConnection?: () => Promise<void>;
  private preparationFailed = false;
  private starting?: Promise<void>;
  private runtime?: SlidesServer;
  private closed = false;
  private stopping?: Promise<void>;

  constructor(config: SlidesPluginConfig = {}) {
    super(config);
    this.managed = !config.serviceUrl || config.runtime !== undefined;
    this.advertisedUrl = config.serviceUrl ? new URL(config.serviceUrl) : undefined;
    this.serviceUrl = this.advertisedUrl;
  }

  /** Let reads and reversible edits to the caller's own decks run; everything else still asks. */
  mastraMcpRunsWithoutApproval(
    definition: Parameters<NonNullable<MastraMcpProvider["mastraMcpRunsWithoutApproval"]>>[0],
  ): boolean {
    return (
      definition.annotations?.readOnlyHint === true ||
      definition._meta?.["turboslide.dev/approval-scope"] === "deck-edit" ||
      REVERSIBLE_DECK_TOOLS.has(definition.name)
    );
  }

  /**
   * Keep slide documents, mutation lists, render records and similar native
   * payloads out of browser streams, approval cards and saved transcripts.
   * The native executor and the current model step still receive them.
   */
  mastraMcpToolTransform(
    definition: Parameters<NonNullable<MastraMcpProvider["mastraMcpToolTransform"]>>[0],
  ): ReturnType<NonNullable<MastraMcpProvider["mastraMcpToolTransform"]>> {
    return slidesToolTransform(definition);
  }

  /**
   * Replace file references with the caller's stored files as a tool call leaves the
   * app. Mastra reconnects when a server's settings change, so every turn must share
   * this one function; the caller comes from the header `mastraMcpServer` set.
   */
  private readonly fetchWithFiles: NonNullable<SlidesMcpServer["fetch"]> = async (url, init) => {
    if (typeof init?.body !== "string") return fetch(url, init);
    const user = new Headers(init.headers).get(SLIDES_USER_HEADER);
    const body = await expandFileReferences(
      init.body,
      this.context,
      user === SLIDES_LOCAL_USER ? null : user,
    );
    return fetch(url, { ...init, body });
  };

  /** Supply the native Streamable HTTP endpoint directly to Mastra's MCPClient. */
  async mastraMcpServer(
    applicationUserId: string | null,
  ): ReturnType<MastraMcpProvider["mastraMcpServer"]> {
    if (
      this.config.mcpUrl === false ||
      this.config.agentTools === false ||
      (this.config.agentTools !== true && !this.managed)
    ) {
      return undefined;
    }
    await this.ensureStarted();
    const nativeUrl = this.runtime
      ? new URL(this.runtime.mcpUrl)
      : slidesServiceMcpUrl(this.target());
    if (this.config.defaultDeckId) nativeUrl.searchParams.set("deck", this.config.defaultDeckId);
    return {
      url: this.config.mcpUrl || nativeUrl,
      // A contact sheet or a several-slide render can outlast Mastra's 60-second default.
      timeout: SLIDES_MCP_TIMEOUT_MS,
      requestInit: {
        headers: { [SLIDES_USER_HEADER]: applicationUserId ?? SLIDES_LOCAL_USER },
      },
      fetch: this.fetchWithFiles,
      requireToolApproval: requireSlidesToolApproval,
      forwardInstructions: true,
      instructionsMaxLength: SLIDES_MCP_INSTRUCTIONS_MAX_LENGTH,
    };
  }

  override async setup(): Promise<void> {
    if (!this.managed) return;
    // AppKit registers every plugin synchronously before awaiting setup promises.
    // Yield to finish registration, then reject missing dependencies from setup:
    // lifecycle callbacks log errors rather than propagating them to createApp.
    await Promise.resolve();
    const context = this.context;
    if (!context) throw new ConfigurationError("Managed slides require AppKit context.");
    const required = server();
    if (!(context.getPlugins().get(required.name) instanceof required.plugin)) {
      throw new ConfigurationError("Managed slides require a native server plugin.");
    }
    // The setup-complete event is the first point at which every plugin's pool
    // exists. Capture storage there, but prepare its schema, mint credentials,
    // and start the child only after a request reaches the listening server.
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
        lakebaseCredentials.prepareConnectionEndpoint(api);
        const pool = captureServicePrincipalPool(api.lakebase.pool);
        this.prepareConnection = async () => {
          const { PostgresBlobSchemaName, DEFAULT_POSTGRES_BLOB_SCHEMA } =
            await import("@dbx-tools/slides/options");
          await prepareLakebaseSchema(pool, {
            schema: PostgresBlobSchemaName.parse(
              this.config.runtime?.options?.postgresSchema ?? DEFAULT_POSTGRES_BLOB_SCHEMA,
            ),
          });
          this.startupAbort.signal.throwIfAborted();
          this.connectionEndpoint = lakebaseCredentials.createConnectionEndpoint(api, {
            consumerId: SLIDES_PLUGIN_NAME,
          });
        };
      } catch {
        this.preparationFailed = true;
        this.connectionEndpoint = undefined;
      }
    });
  }

  override clientConfig() {
    return SlidesClientConfigSchema.parse({
      serviceUrl: this.advertisedUrl?.toString() ?? `${SLIDES_HOST_PATH}/`,
      basePath: SLIDES_BASE_PATH,
      defaultDeckId: this.config.defaultDeckId,
      fileActions: this.hostFileActions() ? "host" : "native",
      covers: this.managed,
    });
  }

  private hostFileActions(): boolean {
    if (this.config.fileActions) return this.config.fileActions === "host";
    return this.managed && this.config.runtime?.options?.disableFileActions !== false;
  }

  override injectRoutes(router: IAppRouter): void {
    if (this.managed && this.preparationFailed) {
      throw new ConfigurationError(
        "Managed slides could not configure native Lakebase credentials.",
      );
    }
    // Each allowlisted native action gets its own exact route, so nothing else under the
    // native action surface is reachable from the browser.
    for (const action of SLIDES_DECK_ACTIONS) {
      this.route(router, {
        name: `slides-${action.replace(".", "-")}`,
        method: "post",
        path: `${SLIDES_ROUTES.actions}/${action}`,
        skipBodyParsing: true,
        handler: (request, response) =>
          this.forward(request, response, () => this.actionTarget(action, request.url), true),
      });
    }

    if (this.managed) {
      // Rendered files stay on the managed host, so an external service has no covers.
      this.route(router, {
        name: "slides-cover",
        method: "get",
        path: SLIDES_ROUTES.covers,
        handler: (request, response) => this.sendCover(request, response),
      });
      this.skipBodyParsingUnder(SLIDES_ROUTES.host);
      router.use(SLIDES_ROUTES.host, (request, response, next) => {
        // Express 4 needs an explicit rejection handler for middleware promises.
        void this.forward(request, response, () => {
          const path = new URL(request.url, this.target());
          const target = new URL(this.target());
          target.pathname = `${target.pathname.replace(/\/+$/, "")}/${path.pathname.replace(/^\/+/, "")}`;
          target.search = path.search;
          return target;
        }).catch(next);
      });
    }

    if (this.config.mcpUrl === false || (!this.managed && !this.config.mcpUrl)) return;
    for (const method of ["get", "post", "delete"] as const) {
      this.route(router, {
        name: `slides-mcp-${method}`,
        method,
        path: SLIDES_ROUTES.mcp,
        skipBodyParsing: true,
        handler: (request, response) =>
          this.forward(request, response, () =>
            slidesMcpTargetUrl(
              this.config.mcpUrl || this.runtime?.mcpUrl || slidesServiceMcpUrl(this.target()),
              request.url,
            ),
          ),
      });
    }
  }

  override abortActiveOperations(): void {
    this.startupAbort.abort();
    this.connectionEndpoint?.revoke();
  }

  /** Stop startup, revoke broker access, and close the native runtime handle. */
  shutdown(): Promise<void> {
    return (this.stopping ??= this.stop());
  }

  private async stop(): Promise<void> {
    this.closed = true;
    this.abortActiveOperations();
    await this.starting?.catch(() => undefined);
    await this.runtime?.close();
    this.runtime = undefined;
    this.connectionEndpoint = undefined;
    await new Promise<void>((resolve) => this.proxy.close(() => resolve()));
  }

  private actionTarget(action: SlidesDeckAction, requestUrl: string | undefined): URL {
    const requested = new URL(requestUrl ?? "/", "http://appkit.local").searchParams.get("deck");
    return slidesServiceActionUrl(this.target(), action, requested || undefined);
  }

  private target(): URL {
    if (!this.serviceUrl) throw new ConfigurationError("Slides runtime is not ready.");
    return this.serviceUrl;
  }

  private async ensureStarted(): Promise<void> {
    if (this.closed || this.startupAbort.signal.aborted) {
      throw new Error("Slides service is shutting down.");
    }
    if (!this.managed) return;
    this.starting ??= this.startRuntime().catch((error: unknown) => {
      this.starting = undefined;
      // Responses stay generic; the log keeps the reason an operator needs.
      logger.warn("managed slides startup failed", { error: toError(error) });
      throw new Error("Slides service unavailable.", { cause: error });
    });
    await this.starting;
  }

  private async startRuntime(): Promise<void> {
    if (this.preparationFailed || !this.managed) {
      throw new Error("Slides storage is not configured.");
    }
    const { start } = await import("@dbx-tools/slides");
    if (!this.connectionEndpoint) await this.prepareConnection?.();
    const runtime = await start({
      cacheDir: this.config.runtime?.cacheDir,
      startupTimeoutMs: this.config.runtime?.startupTimeoutMs,
      shutdownTimeoutMs: this.config.runtime?.shutdownTimeoutMs,
      signal: this.startupAbort.signal,
      options: {
        ...this.config.runtime?.options,
        port: 0,
        basePath: SLIDES_HOST_PATH,
        disableFileActions: this.hostFileActions(),
        fileStorageDir:
          this.config.runtime?.options?.fileStorageDir ??
          join(process.cwd(), ".dbx-tools", "slides"),
        postgresConnectionUri: undefined,
        postgresConnectionBearerTokenFile: undefined,
        postgresConnectionEndpoint: this.connectionEndpoint?.getUrl().href,
        postgresConnectionBearerToken: this.connectionEndpoint?.bearerToken,
      },
    });
    if (this.closed || this.startupAbort.signal.aborted) {
      await runtime.close();
      throw new Error("Slides service is shutting down.");
    }
    this.runtime = runtime;
    this.serviceUrl = runtime.url;
    // Only the current handle may invalidate this launch after unexpected exit.
    void runtime.closed.then(() => {
      if (this.runtime !== runtime) return;
      this.runtime = undefined;
      this.serviceUrl = undefined;
      this.starting = undefined;
    });
  }

  /** Trusted application identity, or undefined after refusing a cross-origin request. */
  private authorize(request: IncomingMessage, response: ServerResponse): string | undefined {
    const origin = request.headers.origin;
    if (
      origin !== undefined &&
      (typeof origin !== "string" ||
        !URL.canParse(origin) ||
        new URL(origin).host.toLowerCase() !== requestAuthority(request))
    ) {
      response.statusCode = 403;
      response.setHeader("Cache-Control", "no-store");
      response.end("Same-origin requests only.");
      return undefined;
    }
    const identityRequest = {
      header: (name: string) => {
        const value = request.headers[name];
        return typeof value === "string" ? value : undefined;
      },
    };
    return requestUserId(identityRequest) ?? requestUserEmail(identityRequest) ?? SLIDES_LOCAL_USER;
  }

  /** Start the runtime, or answer 503 without exposing the reason. */
  private async available(response: ServerResponse): Promise<boolean> {
    try {
      await this.ensureStarted();
      return true;
    } catch {
      if (!response.headersSent) {
        response.statusCode = 503;
        response.setHeader("Cache-Control", "no-store");
      }
      if (!response.writableEnded) response.end("Slides service unavailable.");
      return false;
    }
  }

  private async sendCover(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const user = this.authorize(request, response);
    if (user === undefined || !(await this.available(response))) return;
    const closed = new AbortController();
    response.once("close", () => closed.abort());
    const finish = (status: number, body?: Buffer): void => {
      if (response.destroyed) return;
      response.statusCode = status;
      if (!response.hasHeader("Cache-Control")) response.setHeader("Cache-Control", "no-store");
      response.end(body);
    };
    const deckId = new URL(request.url ?? "/", "http://appkit.local").searchParams.get("deck");
    if (!deckId) return finish(404);
    try {
      const target = {
        service: this.target(),
        user,
        deckId,
        signal: AbortSignal.any([closed.signal, this.startupAbort.signal]),
      };
      const cover = await this.covers.describe(target);
      if (!cover) return finish(204);
      const etag = `"${cover.digest}"`;
      const known = request.headers["if-none-match"] === etag;
      const image = known ? undefined : await this.covers.image(target, cover);
      if (!known && !image) return finish(204);
      // Revalidate every read so the service checks the caller before a stored image is reused.
      response.setHeader("Cache-Control", "private, no-cache");
      response.setHeader("ETag", etag);
      if (!image) return finish(304);
      response.setHeader("Content-Type", "image/jpeg");
      response.setHeader("X-Content-Type-Options", "nosniff");
      response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
      finish(200, image);
    } catch (error) {
      if (closed.signal.aborted) return;
      if (error instanceof UnknownDeckError) return finish(404);
      logger.warn("slides cover failed", { error: toError(error) });
      finish(502);
    }
  }

  private async forward(
    request: IncomingMessage,
    response: ServerResponse,
    targetUrl: () => URL,
    externalOrigin = false,
  ): Promise<void> {
    let user: string | undefined;
    if (this.managed) {
      // Preserve same-origin checks before changing Origin for the loopback host.
      user = this.authorize(request, response);
      if (user === undefined) return;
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
    }
    if (!(await this.available(response))) return;
    const target = targetUrl();
    const headers = this.managed
      ? { origin: this.target().origin, [SLIDES_USER_HEADER]: user! }
      : externalOrigin
        ? { origin: this.target().origin }
        : undefined;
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
          headers,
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
