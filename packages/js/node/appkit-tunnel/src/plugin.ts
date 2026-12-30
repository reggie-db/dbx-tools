/** AppKit plugin adapter for the framework-neutral tunnel authentication runtime. */
import type { IncomingMessage } from "node:http";
import {
  defineManifest,
  lakebase,
  Plugin,
  toPlugin,
  type BasePluginConfig,
  type PluginManifest,
  type ResourceRequirement,
  ResourceType,
} from "@databricks/appkit";
import { getBrandContext, instance, type PluginContextLike } from "@dbx-tools/appkit";
import { type PasswordlessAuthRuntime, resolveAuthStorageConfig } from "@dbx-tools/auth-gate";
import { handlePoolDisconnects } from "@dbx-tools/postgres";
import { AUTH_GATE_PLUGIN_NAME, type authGateClientConfigSchema } from "@dbx-tools/shared-auth";
import { log } from "@dbx-tools/shared-core";
import {
  authOrigin,
  createGateRuntimes,
  ensureEmailAvailable,
  gateApi,
  isTunnelHost,
  resolveAuthGateConfig,
  resolveJwtVerifier,
  tunnelAllowedHosts,
  type AuthGateApi,
  type AuthGateConfig,
  type GateOptions,
  type ResolvedAuthGateConfig,
} from "@dbx-tools/tunnel";
import type { Application } from "express";
import { Pool } from "pg";
import type { Plugin as VitePlugin } from "vite";
import type { z } from "zod";
import { mountGate } from "./gate.ts";
import { signingKey } from "./signing-key.ts";

const logger = log.logger("tunnel:auth");

/** Runtime gate configuration plus native AppKit plugin settings. */
export type AuthGatePluginConfig = AuthGateConfig & BasePluginConfig;

type GateServerApplication = Pick<Application, "get" | "post" | "use">;

type GateMountContext = Pick<NonNullable<Plugin["context"]>, "addMiddleware"> & PluginContextLike;

function serverApplication(context: GateMountContext): GateServerApplication | undefined {
  const server = context.getPlugins().get("server") as
    { serverApplication?: Partial<GateServerApplication> } | undefined;
  const application = server?.serverApplication;
  return application &&
    typeof application.get === "function" &&
    typeof application.post === "function" &&
    typeof application.use === "function"
    ? (application as GateServerApplication)
    : undefined;
}

/** Mount the authentication gate on an AppKit-compatible server context. */
export function mountGateOnContext(context: GateMountContext, options: GateOptions): void {
  const application = serverApplication(context);
  if (application) {
    mountGate(options, (path, handler) => application.use(path, handler));
    return;
  }
  mountGate(options, (path, handler) => context.addMiddleware(path, handler));
}

/**
 * AppKit plugin adapting `@dbx-tools/auth-gate` to tunnel traffic. On `setup()` it registers the login
 * routes (`/api/email/auth/*`) and a gating middleware on the app's OWN Express
 * server via `this.context`, so a public portr caller must prove an email before
 * reaching the app's `/api/*` - see `./gate`. Front-door (platform) traffic and
 * other local callers pass through untouched (the gate keys on the `Host` header).
 */
export class AuthGatePlugin extends Plugin<AuthGatePluginConfig> {
  static manifest = defineManifest<typeof AUTH_GATE_PLUGIN_NAME>({
    name: AUTH_GATE_PLUGIN_NAME,
    displayName: "Auth Gate",
    description: "Better Auth email OTP and passkey access gate for a public tunnel.",
    stability: "beta",
    resources: {
      required: [],
      optional: [
        {
          type: ResourceType.POSTGRES,
          alias: "auth",
          resourceKey: "auth-database",
          description: "Durable users, sessions, OTP records, and passkeys.",
          permission: "CAN_CONNECT_AND_CREATE",
          fields: {
            instance_name: { env: "LAKEBASE_INSTANCE_NAME" },
            database_name: { env: "PGDATABASE" },
          },
        },
      ],
    },
  } satisfies PluginManifest<typeof AUTH_GATE_PLUGIN_NAME>);

  private resolved!: ResolvedAuthGateConfig;
  private readonly runtimes = new Map<string, PasswordlessAuthRuntime>();
  private authPool?: Pool;
  private verifyJwt?: AuthGateApi["verifyJwt"];

  static getResourceRequirements(config: AuthGatePluginConfig): ResourceRequirement[] {
    if (resolveAuthStorageConfig(config).mode !== "lakebase") return [];
    return AuthGatePlugin.manifest.resources.optional.map((resource) => ({
      ...resource,
      required: true,
    }));
  }

  /** Add configured tunnel hosts to Vite's development allowlist. */
  vitePlugins(): VitePlugin[] {
    return [
      {
        name: this.name,
        apply: "serve",
        config: () => ({ server: { allowedHosts: tunnelAllowedHosts(this.config) } }),
      },
    ];
  }

  override async setup(): Promise<void> {
    this.resolved = resolveAuthGateConfig(this.config, { brandName: getBrandContext().name });
    this.verifyJwt = await resolveJwtVerifier(this.resolved);

    if (this.resolved.insecure) {
      logger.warn("insecure mode - the tunnel runs OPEN with no auth gate");
    } else {
      const { key } = await signingKey(this.resolved.sessionCutoffMs);
      const origins = this.resolved.publicDomains.length
        ? this.resolved.publicDomains.map(authOrigin)
        : [authOrigin(this.resolved.publicDomain)];
      // `server()` is deferred, so it does not exist during this plugin's setup.
      // At `setup:complete`, capture Lakebase's service-principal configuration
      // before mounting the gate. Request-scoped `asUser` context cannot change
      // the storage identity after this point.
      this.context?.onLifecycle("setup:complete", async () => {
        // AppKit logs a failed lifecycle hook and still starts the server, so mount
        // first: without an auth runtime the gate denies every tunnel request.
        this.mountGateRoutes();
        try {
          const database = instance(this.context, lakebase)?.exports();
          if (database && this.resolved.storage !== "sqlite") {
            this.authPool = handlePoolDisconnects(new Pool(database.getPgConfig()), (error) =>
              logger.warn("auth database connection dropped; reconnecting on next use", { error }),
            );
          }
          const runtimes = await createGateRuntimes(
            this.resolved,
            origins,
            key,
            this.authPool,
            this.config.authorizeIdentity,
            this.config.sendCode,
          );
          for (const [hostname, runtime] of runtimes) this.runtimes.set(hostname, runtime);
          if (!this.config.sendCode) await ensureEmailAvailable();
        } catch (error) {
          await this.shutdown();
          throw error;
        }
      });
    }

    logger.info("ready", {
      patterns: this.resolved.allow.length,
      sessionTtlSeconds: this.resolved.sessionTtlSeconds,
      publicDomains: this.resolved.publicDomains,
      insecure: this.resolved.insecure,
      passkeys: this.resolved.passkeys,
      storage: this.resolved.storage,
      logoutRedirectPath: this.resolved.logoutRedirectPath,
      sessionCutoff:
        this.resolved.sessionCutoffMs > 0
          ? new Date(this.resolved.sessionCutoffMs).toISOString()
          : null,
    });
  }

  async shutdown(): Promise<void> {
    const runtimes = [...this.runtimes.values()];
    this.runtimes.clear();
    const pool = this.authPool;
    this.authPool = undefined;
    this.verifyJwt = undefined;
    try {
      await Promise.all(runtimes.map((runtime) => runtime.close()));
    } finally {
      await pool?.end();
    }
  }

  /**
   * Register the login routes (`/api/email/auth/*`) and the gating middleware on
   * the app's OWN Express server. At `setup:complete`, the deferred server plugin
   * has constructed its Express app but has not injected plugin routes or static
   * handling, so direct registration puts the gate first. The context's buffered
   * route API remains a fallback for compatible non-standard server plugins.
   */
  private mountGateRoutes(): void {
    const context = this.context;
    if (!context) {
      logger.warn("no plugin context - the auth gate cannot mount its routes");
      return;
    }
    mountGateOnContext(context, {
      gate: this.exports(),
      publicDomain: this.resolved.publicDomains,
      forwardHeaders: this.resolved.forwardHeaders,
      gatePaths: this.resolved.gatePaths,
      brandName: this.resolved.brandName,
      passkeyNamePrefix: this.resolved.passkeyNamePrefix,
    });
  }

  /** Publish gate availability so browser clients probe status only when mounted. */
  override clientConfig(): z.input<typeof authGateClientConfigSchema> {
    return { enabled: !this.resolved.insecure };
  }

  override exports(): AuthGateApi {
    const api = gateApi(this.runtimes, this.verifyJwt);
    return {
      ...api,
      // A tunnel host stays protected when its auth runtime failed to start.
      isProtectedHost: (headers) =>
        api.isProtectedHost(headers) ||
        (!this.resolved.insecure &&
          isTunnelHost(
            { headers: { host: headers.get("host") ?? undefined } } as IncomingMessage,
            this.resolved.publicDomains,
          )),
      close: () => this.shutdown(),
    };
  }
}

/** Factory: `authGate({ allow, subject, ... })` for an AppKit `plugins` array. */
export const authGate = toPlugin(AuthGatePlugin);
