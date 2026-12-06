/**
 * `authGate()` - the AppKit adapter around `@dbx-tools/auth-gate`.
 *
 * It has NO routes of its own: the tunnel PROXY (not an HTTP server) calls the
 * handlers this plugin exposes via {@link AuthGatePlugin.exports}. The plugin
 * owns tunnel authorization, AppKit Lakebase discovery, email delivery, and
 * transport mounting. Better Auth owns users, OTPs, sessions, rate limits, and
 * passkeys. `createApp` can run this plugin with or without `server()`.
 *
 * Options come from CLI flags OR env, with sensible defaults - see
 * {@link resolveAuthGateConfig}. The one runtime dependency the plugin can't
 * resolve itself is HOW to email the code, so it takes a `sendCode` callback the
 * app wires to the email plugin.
 *
 * @module
 */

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
import { getBrandContext, instance } from "@dbx-tools/appkit";
import {
  type AuthorizeIdentity,
  type AuthEmailOptions,
  type AuthStorageMode,
  type PasswordlessAuthRuntime,
  normalizeLogoutRedirectPath,
  createPasswordlessAuth,
  AuthStorageConfigSchema,
  resolveAuthStorageConfig,
  createAuthStorage,
} from "@dbx-tools/auth-gate";
import { configUtils, projectUtils, string, positiveInt, boolean } from "@dbx-tools/core";
import { AUTH_BASE_PATH } from "@dbx-tools/shared-auth";
import { log, defaultBrandContext, parseList, trimToNull } from "@dbx-tools/shared-core";
import type { RequestHandler } from "express";
import { z } from "zod";
import { TUNNEL_CONFIG } from "./_config.ts";
import { looksLikeEmail, matchesAllowlist } from "./allowlist.ts";
import { mountGate, type GateOptions } from "./gate.ts";
import { ensureEmailAvailable, sendCode as defaultSendCode } from "./send-code.ts";
import { KEY_TTL_SECONDS, resolveSessionCutoff, signingKey } from "./signing-key.ts";

const logger = log.logger("tunnel:auth");

interface GateServerApplication {
  get(path: string, handler: RequestHandler): unknown;
  post(path: string, handler: RequestHandler): unknown;
  use(path: string, handler: RequestHandler): unknown;
}

interface GateMountContext {
  addRoute(method: string, path: string, handler: RequestHandler): void;
  addMiddleware(path: string, handler: RequestHandler): void;
  getPlugins(): ReadonlyMap<string, unknown>;
}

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
    mountGate(
      options,
      (method, path, handler) => application[method](path, handler),
      (path, handler) => application.use(path, handler),
    );
    return;
  }
  mountGate(
    options,
    (method, path, handler) => context.addRoute(method, path, handler),
    (path, handler) => context.addMiddleware(path, handler),
  );
}

const text = (description: string) => z.string().trim().min(1).optional().describe(description);
const textOrList = (description: string) =>
  z
    .union([z.string(), z.array(z.string())])
    .optional()
    .describe(description);

export const AuthGateConfigSchema = AuthStorageConfigSchema.extend({
  allow: textOrList("Email allow-list patterns."),
  subject: text("Verification email subject."),
  brandName: text("Verification email brand name."),
  passkeys: z.boolean().optional().describe("Passkey sign-in and enrollment."),
  passkeyNamePrefix: text("Prefix for humanized tunnel passkey names."),
  message: text("Verification email message."),
  sessionTtlSeconds: z.coerce
    .number<number>()
    .positive()
    .optional()
    .describe("Session lifetime in seconds."),
  codeTtlSeconds: z.coerce
    .number<number>()
    .positive()
    .optional()
    .describe("One-time-code lifetime in seconds."),
  maxAttempts: z.coerce
    .number<number>()
    .int()
    .positive()
    .optional()
    .describe("Maximum verification attempts per code."),
  sessionCutoff: z
    .union([z.string(), z.number(), z.date()])
    .optional()
    .describe("Session invalidation cutoff."),
  logoutRedirectPath: text("Same-origin path returned after logout."),
  publicDomain: text("Primary public tunnel domain."),
  publicDomains: textOrList("Additional public tunnel domains."),
  forwardHeaders: textOrList("Additional forwarded request header patterns."),
  gatePaths: textOrList("Additional path prefixes requiring authentication."),
  insecure: z.boolean().optional().describe("Run without an authentication gate."),
})
  .strict()
  .describe("Serializable authentication gate configuration.");

type SerializableAuthGateConfig = z.input<typeof AuthGateConfigSchema>;

/** Options for the {@link authGate} plugin. */
export type AuthGateConfig = BasePluginConfig &
  SerializableAuthGateConfig & {
    sendCode?: (email: string, code: string, opts: SendCodeOptions) => Promise<void>;
    authorizeIdentity?: AuthorizeIdentity;
  };

/** Branding and expiry metadata passed to {@link AuthGateConfig.sendCode}. */
export type SendCodeOptions = AuthEmailOptions;

/** Resolved gate config with env fallbacks + defaults applied. */
export interface ResolvedAuthGateConfig {
  allow: string[];
  subject: string;
  brandName: string;
  passkeys: boolean;
  passkeyNamePrefix: string;
  message: string;
  sessionTtlSeconds: number;
  codeTtlSeconds: number;
  maxAttempts: number;
  /** Force-clear cutoff in epoch ms; `0` when unset. */
  sessionCutoffMs: number;
  /** Same-origin path returned after logout. */
  logoutRedirectPath: string;
  /** Primary public domain; `undefined` when Portr is not configured. */
  publicDomain?: string;
  /** All public tunnel domains accepted by the gate. */
  publicDomains: string[];
  /** Extra `x-` headers tunnel traffic may forward (unioned with the defaults). */
  forwardHeaders: string[];
  /** Path prefixes to gate beyond `/api/` (e.g. `/ws`). */
  gatePaths: string[];
  /** Run OPEN with no gate. */
  insecure: boolean;
  storage: AuthStorageMode;
  sqlitePath?: string;
  schemaName?: string;
}

const DEFAULTS = {
  subject: "Your verification code",
  // The repo-wide brand context's display name, NOT a hardcoded product string:
  // this name is what the recipient reads in the code email, so it has to be the
  // same identity the rest of the app presents. A host with its own
  // `branding/brand.yaml` overrides it by passing `brandName`; the shared default
  // is the fallback when nothing is configured.
  brandName: defaultBrandContext.name,
  passkeys: true,
  message: "Your verification code is:",
  // 30 days, the same window the cache-backed signing key is stored for.
  sessionTtlSeconds: KEY_TTL_SECONDS,
  codeTtlSeconds: 600,
  maxAttempts: 5,
  logoutRedirectPath: "/",
};

/** Merge {@link AuthGateConfig} over env over defaults into a resolved config. */
export function resolveAuthGateConfig(config: AuthGateConfig): ResolvedAuthGateConfig {
  const storage = resolveAuthStorageConfig({
    storage:
      config.storage ??
      (configUtils.text("TUNNEL_AUTH_STORAGE", TUNNEL_CONFIG) as AuthStorageMode | undefined),
    sqlitePath: config.sqlitePath ?? configUtils.text("TUNNEL_AUTH_SQLITE_PATH", TUNNEL_CONFIG),
    schemaName: config.schemaName ?? configUtils.text("TUNNEL_AUTH_SCHEMA", TUNNEL_CONFIG),
  });
  const publicDomain = string(config.publicDomain, "TUNNEL_PUBLIC_DOMAIN", TUNNEL_CONFIG);
  const frpPublicDomain = configUtils.text("TUNNEL_FRP_PUBLIC_DOMAIN", TUNNEL_CONFIG);
  const brandName =
    string(config.brandName, "TUNNEL_AUTH_BRAND_NAME", TUNNEL_CONFIG) ?? DEFAULTS.brandName;
  return {
    // Both sources are unioned rather than one overriding: a deployment-wide
    // TUNNEL_AUTH_ALLOW and a per-invocation `--allow` should both grant access.
    // Hence `parseList` on each rather than `config.list`, which stops at the
    // first source that yields anything.
    allow: [
      ...parseList(config.allow),
      ...parseList(configUtils.text("TUNNEL_AUTH_ALLOW", TUNNEL_CONFIG)),
    ],
    subject: string(config.subject, "TUNNEL_AUTH_SUBJECT", TUNNEL_CONFIG) ?? DEFAULTS.subject,
    brandName,
    passkeys: boolean(config.passkeys, "TUNNEL_AUTH_PASSKEYS", TUNNEL_CONFIG) ?? DEFAULTS.passkeys,
    passkeyNamePrefix:
      string(config.passkeyNamePrefix, "TUNNEL_AUTH_PASSKEY_NAME_PREFIX", TUNNEL_CONFIG) ??
      projectUtils.name(),
    message: string(config.message, "TUNNEL_AUTH_MESSAGE", TUNNEL_CONFIG) ?? DEFAULTS.message,
    sessionTtlSeconds: positiveInt(
      config.sessionTtlSeconds,
      "TUNNEL_AUTH_SESSION_TTL",
      DEFAULTS.sessionTtlSeconds,
      TUNNEL_CONFIG,
    ),
    codeTtlSeconds: positiveInt(
      config.codeTtlSeconds,
      "TUNNEL_AUTH_CODE_TTL",
      DEFAULTS.codeTtlSeconds,
      TUNNEL_CONFIG,
    ),
    maxAttempts: config.maxAttempts ?? DEFAULTS.maxAttempts,
    sessionCutoffMs: resolveSessionCutoff(config.sessionCutoff),
    logoutRedirectPath: normalizeLogoutRedirectPath(
      string(config.logoutRedirectPath, "TUNNEL_AUTH_LOGOUT_REDIRECT", TUNNEL_CONFIG) ??
        DEFAULTS.logoutRedirectPath,
    ),
    publicDomain,
    publicDomains: [
      ...new Set(
        [publicDomain, frpPublicDomain, ...parseList(config.publicDomains)].filter(
          (value): value is string => !!value,
        ),
      ),
    ],
    forwardHeaders: [
      ...parseList(config.forwardHeaders),
      ...parseList(configUtils.text("TUNNEL_FORWARD_HEADERS", TUNNEL_CONFIG)),
    ],
    gatePaths: [
      ...parseList(config.gatePaths),
      ...parseList(configUtils.text("TUNNEL_GATE_PATHS", TUNNEL_CONFIG)),
    ],
    insecure: boolean(config.insecure, "TUNNEL_INSECURE", TUNNEL_CONFIG) ?? false,
    storage: storage.mode,
    sqlitePath: storage.sqlitePath,
    schemaName: storage.schemaName,
  };
}

/** The owning passwordless runtime exposed by {@link AuthGatePlugin.exports}. */
export interface AuthGateApi extends PasswordlessAuthRuntime {
  /** Whether these headers target a public host protected by this gate. */
  isProtectedHost(headers: Headers): boolean;
}

/**
 * AppKit plugin adapting `@dbx-tools/auth-gate` to tunnel traffic. On `setup()` it registers the login
 * routes (`/api/email/auth/*`) and a gating middleware on the app's OWN Express
 * server via `this.context`, so a public portr caller must prove an email before
 * reaching the app's `/api/*` - see `./gate`. Front-door (platform) traffic and
 * other local callers pass through untouched (the gate keys on the `Host` header).
 */
export class AuthGatePlugin extends Plugin<AuthGateConfig> {
  static manifest = defineManifest<"authGate">({
    name: "authGate",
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
  } satisfies PluginManifest<"authGate">);

  private resolved!: ResolvedAuthGateConfig;
  private readonly runtimes = new Map<string, PasswordlessAuthRuntime>();

  static getResourceRequirements(config: AuthGateConfig): ResourceRequirement[] {
    if (resolveAuthStorageConfig(config).mode !== "lakebase") return [];
    return [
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
        required: true,
      },
    ];
  }

  override async setup(): Promise<void> {
    this.resolved = resolveAuthGateConfig(this.config);
    if (!this.config.brandName && !configUtils.text("TUNNEL_AUTH_BRAND_NAME", TUNNEL_CONFIG)) {
      this.resolved.brandName = getBrandContext().name;
    }

    if (this.resolved.insecure) {
      logger.warn("insecure mode - the tunnel runs OPEN with no auth gate");
    } else {
      const { key } = await signingKey(this.resolved.sessionCutoffMs);
      const origins = this.resolved.publicDomains.length
        ? this.resolved.publicDomains.map(authOrigin)
        : [authOrigin(this.resolved.publicDomain)];
      // `server()` is deferred, so it does not exist during this plugin's setup.
      // At `setup:complete`, capture Lakebase's ambient service-principal pool
      // before mounting the gate. Request-scoped `asUser` context cannot change
      // the storage identity after this point.
      this.context?.onLifecycle("setup:complete", async () => {
        const pool = instance(this.context, lakebase)?.exports().pool;
        for (const origin of new Set(origins)) {
          const storage = await createAuthStorage(this.resolved, pool);
          this.runtimes.set(
            new URL(origin).hostname.toLowerCase(),
            await createPasswordlessAuth({
              storage,
              baseURL: origin,
              trustedOrigins: [origin],
              basePath: AUTH_BASE_PATH,
              appName: this.resolved.brandName,
              passkeys: this.resolved.passkeys,
              passkeyNamePrefix: this.resolved.passkeyNamePrefix,
              secret: Buffer.from(key).toString("base64url"),
              sessionTtlSeconds: this.resolved.sessionTtlSeconds,
              sessionCutoffMs: this.resolved.sessionCutoffMs,
              logoutRedirectPath: this.resolved.logoutRedirectPath,
              codeTtlSeconds: this.resolved.codeTtlSeconds,
              maxAttempts: this.resolved.maxAttempts,
              authorizeIdentity: (email) => this.authorizeIdentity(email),
              sendCode: (email, code, options) => this.sendCode(email, code, options),
              subject: this.resolved.subject,
              message: this.resolved.message,
            }),
          );
        }
        this.mountGateRoutes();
        // Fail fast once the sibling email plugin has primed its transport: a
        // gate that cannot email a code lets nobody in.
        if (!this.config.sendCode) await ensureEmailAvailable();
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
    await Promise.all([...this.runtimes.values()].map((runtime) => runtime.close()));
    this.runtimes.clear();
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

  /** The code sender: the configured `sendCode`, else the shared-transport default. */
  private get sendCode(): NonNullable<AuthGateConfig["sendCode"]> {
    return this.config.sendCode ?? defaultSendCode;
  }

  private authorizeIdentity(email: string): boolean | Promise<boolean> {
    if (this.config.authorizeIdentity) return this.config.authorizeIdentity(email);
    return looksLikeEmail(email) && matchesAllowlist(email, this.resolved.allow);
  }

  override exports(): AuthGateApi {
    const runtime = (headers?: Headers, request?: Request) => {
      const hostname = _authHostname(headers, request);
      return hostname ? this.runtimes.get(hostname) : this.runtimes.values().next().value;
    };
    return {
      basePath: AUTH_BASE_PATH,
      passkeysEnabled: [...this.runtimes.values()].some((entry) => entry.passkeysEnabled),
      isProtectedHost: (headers) => {
        const hostname = _authHostname(headers);
        return hostname ? this.runtimes.has(hostname) : false;
      },
      handler: (request) =>
        runtime(request.headers, request)?.handler(request) ??
        Promise.resolve(new Response("Not Found", { status: 404 })),
      session: (headers) => runtime(headers)?.session(headers) ?? Promise.resolve(undefined),
      status: (headers) =>
        runtime(headers)?.status(headers) ??
        Promise.resolve({ authenticated: false, enabled: false, passkeysEnabled: false }),
      close: () => this.shutdown(),
    };
  }
}

/** Resolve an exact request hostname without widening it to a parent domain. */
function _authHostname(headers?: Headers, request?: Request): string | undefined {
  const host = headers?.get("host")?.trim();
  try {
    if (host) return new URL(`https://${host}`).hostname.toLowerCase();
    return request ? new URL(request.url).hostname.toLowerCase() : undefined;
  } catch {
    return undefined;
  }
}

function authOrigin(publicDomain?: string): string {
  const value = trimToNull(publicDomain);
  if (!value) return "http://localhost";
  if (/^https?:\/\//i.test(value)) return new URL(value).origin;
  const host = value.split("/")[0]!;
  const local = host === "localhost" || host.startsWith("localhost:");
  return `${local ? "http" : "https"}://${host}`;
}

/** Factory: `authGate({ allow, subject, ... })` for an AppKit `plugins` array. */
export const authGate = toPlugin(AuthGatePlugin);
