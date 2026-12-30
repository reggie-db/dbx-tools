import type { IncomingHttpHeaders, IncomingMessage, Server as HttpServer } from "node:http";
import type { Socket } from "node:net";
import {
  lakebase,
  toPlugin,
  type IAppRouter,
  type PluginManifest,
  type WorkspaceClient,
} from "@databricks/appkit";
import {
  executeFromRegistry,
  type ToolkitEntry,
  type ToolkitOptions,
  type ToolRegistry,
} from "@databricks/appkit/beta";
import {
  captureServicePrincipalPool,
  createWorkspaceClient,
  defineOperations,
  entries,
  executionContextUserId,
  openEventStream,
  type AgentToolExecutionContext,
  requestHeaders,
  require,
  ToolRegistryPlugin,
  toolRegistryFromOperations,
  tryGetExecutionContext,
  writeEvent,
} from "@dbx-tools/appkit";
import type { LakeboxAuth } from "@dbx-tools/lakebox";
import { USER_ID_HEADER, USER_EMAIL_HEADER } from "@dbx-tools/shared-core";
import {
  createLakeboxServiceOperationSchema,
  executeLakeboxCommandOperationSchema,
  getLakeboxOperationSchema,
  getLakeboxServiceLogsOperationSchema,
  LAKEBOX_PLUGIN_NAME,
  LAKEBOX_ROUTES,
  lakeboxCommandRequestSchema,
  lakeboxServiceActionSchema,
  lakeboxServiceLogsRequestSchema,
  listLakeboxServicesOperationSchema,
  removeLakeboxServiceOperationSchema,
  startLakeboxServiceOperationSchema,
  stopLakeboxServiceOperationSchema,
  type CreateLakeboxServiceRequest,
  type LakeboxClientConfigInput,
  type LakeboxCommandRequest,
  type LakeboxService,
  type LakeboxServiceLogsRequest,
} from "@dbx-tools/shared-lakebox";
import type { Application, Request, Response } from "express";
import type { JSONSchema7 } from "json-schema";
import { z } from "zod";
import { LakeboxResourceRegistry } from "./_resource-registry.ts";
import { LakeboxServiceSnapshots } from "./_service-snapshots.ts";
import {
  LakeboxPluginConfigSchema,
  resolveLakeboxPluginConfig,
  type LakeboxPluginConfig,
} from "./config.ts";
import { LakeboxRuntime, type LakeboxLegacyPool } from "./runtime.ts";
import { withServiceOrigin } from "./services.ts";

interface ServerExtension {
  addExtension(fn: (application: Application) => void): void;
  getServer(): HttpServer;
}

interface UpgradeIdentityGate {
  isProtectedHost(headers: Headers): boolean;
  session(headers: Headers): Promise<string | undefined>;
}

const CONFIG_SCHEMA = z.toJSONSchema(LakeboxPluginConfigSchema) as JSONSchema7;

/**
 * AppKit plugin for the single app Lakebox.
 *
 * Registers user-scoped REST routes, agent tools, the deterministic service
 * proxy, and WebSocket upgrade handling. Every Lakebox lifecycle call uses the
 * app service principal; the authenticated request identity only selects the
 * user's Lakebox account and authorizes that user's routes.
 */
export class AppKitLakeboxPlugin extends ToolRegistryPlugin<LakeboxPluginConfig> {
  static manifest = {
    name: LAKEBOX_PLUGIN_NAME,
    displayName: "Lakebox",
    description:
      "Runs per-user services, terminals, desktops, and commands in one lazily created Databricks Lakebox.",
    stability: "beta",
    resources: { required: [], optional: [] },
    config: { schema: CONFIG_SCHEMA },
  } satisfies PluginManifest<typeof LAKEBOX_PLUGIN_NAME>;

  readonly runtime: LakeboxRuntime;
  private mounted = false;
  private httpServer?: HttpServer;
  private upgradeAttachTimer?: ReturnType<typeof setTimeout>;
  private upgradeIdentityGate?: UpgradeIdentityGate;
  private readonly upgradeHandler = (request: IncomingMessage, socket: Socket, head: Buffer) => {
    void this.handleUpgrade(request, socket, head);
  };

  /** Creates a plugin with a supplied shared runtime or one from resolved config. */
  constructor(config: LakeboxPluginConfig = {}) {
    super(config);
    this.runtime = config.runtime ?? new LakeboxRuntime(resolveLakeboxPluginConfig(config));
  }

  protected get toolRegistry(): ToolRegistry {
    return this.createToolRegistry();
  }

  override async setup(): Promise<void> {
    this.context?.onLifecycle("setup:complete", async () => {
      const pool = captureServicePrincipalPool(
        require(this.context, lakebase, "appkit-lakebox").exports().pool,
      );
      const workspaceClient = await createWorkspaceClient();
      this.runtime.initialize(
        lakeboxAuth(workspaceClient),
        (headers) => this.requestIdentity(headers),
        new LakeboxServiceSnapshots(),
        new LakeboxResourceRegistry(this.runtime.config.application, pool),
      );
      void this.runtime.cleanupLegacy(pool as LakeboxLegacyPool);
      const server = this.context?.getPlugins().get("server") as ServerExtension | undefined;
      if (!server || this.mounted) return;
      this.upgradeIdentityGate = resolveUpgradeIdentityGate(
        this.context?.getPlugins().get("authGate"),
      );
      server.addExtension((application) => application.use(this.runtime.routes.middleware()));
      this.mounted = true;
      this.attachUpgradeHandler(server);
    });
  }

  override injectRoutes(router: IAppRouter): void {
    const json = (
      name: string,
      method: "get" | "post" | "delete",
      path: string,
      handler: (identity: string, req: Request) => Promise<unknown>,
    ) =>
      this.route(router, {
        name,
        method,
        path,
        handler: async (req, res) => {
          res.json(await handler(this.resolveUserId(req), req));
        },
      });
    json("status", "get", LAKEBOX_ROUTES.status, (identity) => this.runtime.summary(identity));
    json("start", "post", LAKEBOX_ROUTES.start, async (identity) => {
      await this.runtime.start();
      return this.runtime.summary(identity);
    });
    json("stop", "post", LAKEBOX_ROUTES.stop, async (identity) => {
      await this.runtime.stop();
      return this.runtime.summary(identity);
    });
    json(
      "executeCommand",
      "post",
      LAKEBOX_ROUTES.commands,
      (identity, req) =>
        this.runtime.execute(identity, lakeboxCommandRequestSchema.parse(req.body ?? {})).result,
    );
    json("services", "get", LAKEBOX_ROUTES.services, async (identity) => ({
      services: await this.runtime.listServices(identity),
    }));
    json("createService", "post", LAKEBOX_ROUTES.services, async (identity, req) => ({
      service: await this.runtime.createService(identity, req.body ?? {}),
    }));
    json("startService", "post", LAKEBOX_ROUTES.serviceStart, async (identity, req) => ({
      service: await this.runtime.startService(identity, serviceName(req)),
    }));
    json("stopService", "post", LAKEBOX_ROUTES.serviceStop, async (identity, req) => ({
      service: await this.runtime.stopService(identity, serviceName(req)),
    }));
    json("removeService", "delete", LAKEBOX_ROUTES.service, async (identity, req) => ({
      removed: await this.runtime.removeService(identity, serviceName(req)),
    }));
    json("serviceLogs", "get", LAKEBOX_ROUTES.serviceLogs, (identity, req) =>
      this.runtime.serviceLogs(
        identity,
        lakeboxServiceLogsRequestSchema.parse({
          name: req.params.name,
          maxLines: req.query.maxLines,
          maxChars: req.query.maxChars,
        }),
      ),
    );
    json("metrics", "get", LAKEBOX_ROUTES.metrics, () => this.runtime.metricsResponse());
    this.route(router, {
      name: "metricsStream",
      method: "get",
      path: LAKEBOX_ROUTES.metricsStream,
      handler: async (_req, res) => this.streamMetrics(res),
    });
  }

  /** Returns browser-safe route defaults published through AppKit client config. */
  override clientConfig(): LakeboxClientConfigInput {
    return { routePrefix: this.runtime.config.routePrefix };
  }

  /** Returns selected AppKit toolkit entries backed by this plugin's agent tools. */
  toolkit(options?: ToolkitOptions): Record<string, ToolkitEntry> {
    return entries(LAKEBOX_PLUGIN_NAME, this.getAgentTools(), {
      ...options,
      prefix: options?.prefix ?? "",
    });
  }

  /** Executes one registered agent tool for the current execution identity. */
  override executeAgentTool(
    name: string,
    args: unknown,
    signal?: AbortSignal,
    context?: AgentToolExecutionContext,
  ): Promise<unknown> {
    return executeFromRegistry(
      this.createToolRegistry(context?.resourceId, context?.origin),
      name,
      args,
      signal,
    );
  }

  /** Returns the typed sibling-plugin API. */
  override exports() {
    return {
      summary: (identity: string) => this.runtime.summary(identity),
      start: () => this.runtime.start(),
      stop: () => this.runtime.stop(),
      delete: () => this.runtime.delete(),
      executeCommand: (identity: string, input: LakeboxCommandRequest) =>
        this.runtime.execute(identity, input).result,
      listServices: (identity: string) => this.runtime.listServices(identity),
      createService: (identity: string, input: CreateLakeboxServiceRequest) =>
        this.runtime.createService(identity, input),
      startService: (identity: string, name: string) => this.runtime.startService(identity, name),
      stopService: (identity: string, name: string) => this.runtime.stopService(identity, name),
      removeService: (identity: string, name: string) => this.runtime.removeService(identity, name),
      serviceLogs: (identity: string, input: LakeboxServiceLogsRequest) =>
        this.runtime.serviceLogs(identity, input),
      operations: (identity?: string) => this.operations(identity),
      toolkit: (options?: ToolkitOptions) => this.toolkit(options),
    };
  }

  /** Cancels in-flight work before shutdown tears down resources. */
  override abortActiveOperations(): void {
    this.runtime.abortActiveOperations();
  }

  /** Detaches WebSocket handling and closes the shared runtime. */
  async shutdown(): Promise<void> {
    if (this.upgradeAttachTimer) clearTimeout(this.upgradeAttachTimer);
    this.upgradeAttachTimer = undefined;
    this.httpServer?.off("upgrade", this.upgradeHandler);
    this.httpServer = undefined;
    await this.runtime.close();
  }

  /** Returns the Zod-owned operation contracts used by agent tools. */
  operations(identity?: string, origin?: string) {
    const user = () => identity ?? this.executionIdentity();
    const presentService = (value: LakeboxService) => omitLog(withServiceOrigin(value, origin));
    return defineOperations({
      get_lakebox: {
        schema: getLakeboxOperationSchema,
        execute: async (_input, signal) => {
          const summary = await this.runtime.summary(user(), signal);
          return { ...summary, services: summary.services.map(presentService) };
        },
      },
      execute_lakebox_command: {
        schema: executeLakeboxCommandOperationSchema,
        execute: (input, signal) => this.runtime.execute(user(), input, signal).result,
      },
      list_lakebox_services: {
        schema: listLakeboxServicesOperationSchema,
        execute: async (_input, signal) => ({
          services: (await this.runtime.listServices(user(), signal)).map(presentService),
        }),
      },
      create_lakebox_service: {
        schema: createLakeboxServiceOperationSchema,
        execute: async (input, signal) => ({
          service: presentService(await this.runtime.createService(user(), input, signal)),
        }),
      },
      start_lakebox_service: {
        schema: startLakeboxServiceOperationSchema,
        execute: async (input, signal) => ({
          service: presentService(await this.runtime.startService(user(), input.name, signal)),
        }),
      },
      stop_lakebox_service: {
        schema: stopLakeboxServiceOperationSchema,
        execute: async (input, signal) => ({
          service: presentService(await this.runtime.stopService(user(), input.name, signal)),
        }),
      },
      remove_lakebox_service: {
        schema: removeLakeboxServiceOperationSchema,
        execute: async (input, signal) => ({
          removed: await this.runtime.removeService(user(), input.name, signal),
        }),
      },
      get_lakebox_service_logs: {
        schema: getLakeboxServiceLogsOperationSchema,
        execute: (input, signal) => this.runtime.serviceLogs(user(), input, signal),
      },
    });
  }

  private createToolRegistry(identity?: string, origin?: string): ToolRegistry {
    return toolRegistryFromOperations(this.operations(identity, origin));
  }

  private executionIdentity(): string {
    const context = tryGetExecutionContext();
    if (!context) throw new Error("Lakebox tools require an AppKit execution context");
    return executionContextUserId(context);
  }

  /**
   * Resolves route identity with the same rules as REST: the forwarded user,
   * or AppKit's development user for direct loopback navigation outside
   * production. Everything else is anonymous and fails closed.
   */
  private requestIdentity(headers: IncomingHttpHeaders): string | undefined {
    const forwarded = headerValue(headers[USER_ID_HEADER])?.trim();
    if (forwarded) return forwarded;
    if (process.env.NODE_ENV !== "development" || !isLoopbackHost(headerValue(headers.host))) {
      return undefined;
    }
    try {
      return this.resolveUserId({
        header: (name: string) => headerValue(headers[name.toLowerCase()]),
      } as unknown as Request);
    } catch {
      return undefined;
    }
  }

  private async streamMetrics(res: Response): Promise<void> {
    const initial = await this.runtime.metricsResponse();
    res.statusCode = 200;
    const signal = openEventStream(res);
    writeEvent(res, { data: initial });
    const unsubscribe = this.runtime.subscribeMetrics((snapshot) => {
      if (!signal.aborted) {
        writeEvent(res, { data: { status: "running", series: [snapshot] } });
      }
    });
    signal.addEventListener("abort", unsubscribe, { once: true });
  }

  private attachUpgradeHandler(server: ServerExtension): void {
    if (this.httpServer || this.upgradeAttachTimer) return;
    try {
      this.httpServer = server.getServer();
      this.httpServer.on("upgrade", this.upgradeHandler);
    } catch {
      this.upgradeAttachTimer = setTimeout(() => {
        this.upgradeAttachTimer = undefined;
        this.attachUpgradeHandler(server);
      }, 10);
      this.upgradeAttachTimer.unref?.();
    }
  }

  private async handleUpgrade(
    request: IncomingMessage,
    socket: Socket,
    head: Buffer,
  ): Promise<void> {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (!this.runtime.routes.canHandleUpgrade(path)) return;
    const gate = this.upgradeIdentityGate;
    if (gate) {
      const headers = requestHeaders(request);
      if (gate.isProtectedHost(headers)) {
        delete request.headers[USER_ID_HEADER];
        delete request.headers[USER_EMAIL_HEADER];
        const userId = await gate.session(headers);
        if (!userId) {
          socket.destroy();
          return;
        }
        request.headers[USER_ID_HEADER] = userId;
        request.headers[USER_EMAIL_HEADER] = userId;
      }
    }
    if (!(await this.runtime.routes.handleUpgrade(request, socket, head))) socket.destroy();
  }
}

/** Adapt AppKit's modular auth seam to the Lakebox transport contract. */
function lakeboxAuth(client: WorkspaceClient): LakeboxAuth {
  let host: string | undefined;
  return {
    get host() {
      return host;
    },
    async ensureResolved() {
      host = await client.getHost();
    },
    authenticate: (headers) => client.authenticate(headers),
  };
}

function serviceName(req: Request): string {
  return lakeboxServiceActionSchema.parse({ name: req.params.name }).name;
}

function omitLog<T extends { log?: string }>({ log: _log, ...value }: T): Omit<T, "log"> {
  return value;
}

function headerValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function isLoopbackHost(host: string | undefined): boolean {
  if (!host) return false;
  try {
    const hostname = new URL(`http://${host}`).hostname.toLowerCase();
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  } catch {
    return false;
  }
}

function resolveUpgradeIdentityGate(plugin: unknown): UpgradeIdentityGate | undefined {
  const exports = (plugin as { exports?: () => unknown } | undefined)?.exports?.();
  if (
    typeof (exports as UpgradeIdentityGate | undefined)?.isProtectedHost !== "function" ||
    typeof (exports as UpgradeIdentityGate | undefined)?.session !== "function"
  ) {
    return undefined;
  }
  return exports as UpgradeIdentityGate;
}

/** AppKit plugin factory for {@link AppKitLakeboxPlugin}. */
export const lakebox = toPlugin(AppKitLakeboxPlugin);
