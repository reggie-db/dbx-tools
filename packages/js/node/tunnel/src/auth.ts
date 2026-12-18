/** Framework-neutral passwordless tunnel configuration and runtime construction. */
import {
  type AuthorizeIdentity,
  type PasswordlessAuthOptions,
  type PasswordlessAuthRuntime,
  normalizeLogoutRedirectPath,
  createPasswordlessAuth,
  AuthStorageConfigSchema,
  resolveAuthStorageConfig,
  createAuthStorage,
} from "@dbx-tools/auth-gate";
import { configUtils, projectUtils } from "@dbx-tools/core";
import { AUTH_BASE_PATH } from "@dbx-tools/shared-auth";
import { defaultBrandContext, parseList, trimToNull } from "@dbx-tools/shared-core";
import { jwtVerify } from "jose";
import { z } from "zod";
import { looksLikeEmail, matchesAllowlist } from "./allowlist.ts";
import { TUNNEL_CONFIG } from "./config.ts";
import { FrpOptionsSchema } from "./frp.ts";
import { sendCode as defaultSendCode } from "./send-code.ts";
import { KEY_TTL_SECONDS, resolveSessionCutoff } from "./signing-key.ts";

const text = (description: string) => z.string().trim().min(1).optional().describe(description);
const JWT_SECRET_NAME_KEY = "TUNNEL_JWT_SECRET_NAME";
const textOrList = (description: string) =>
  z
    .preprocess(
      (value: string | readonly string[]) => (typeof value === "string" ? parseList(value) : value),
      z.array(z.string().trim().min(1)),
    )
    .optional()
    .describe(description);

const storageFields = AuthStorageConfigSchema.shape;

export const AuthGateConfigSchema = AuthStorageConfigSchema.extend({
  storage: storageFields.storage.meta({ env: "TUNNEL_AUTH_STORAGE" }),
  schemaName: storageFields.schemaName.meta({ env: "TUNNEL_AUTH_SCHEMA" }),
  sqlitePath: storageFields.sqlitePath.meta({ env: "TUNNEL_AUTH_SQLITE_PATH" }),
  allow: textOrList("Email allow-list patterns.").meta({
    env: "TUNNEL_AUTH_ALLOW",
    merge: "union",
  }),
  restrictTo: textOrList(
    "Exclusive email patterns for this route; replaces shared and ambient allow lists.",
  ).meta({ env: [] }),
  subject: text("Verification email subject.").meta({ env: "TUNNEL_AUTH_SUBJECT" }),
  brandName: text("Verification email brand name.").meta({ env: "TUNNEL_AUTH_BRAND_NAME" }),
  passkeys: z
    .boolean()
    .optional()
    .describe("Passkey sign-in and enrollment.")
    .meta({ env: "TUNNEL_AUTH_PASSKEYS" }),
  passkeyNamePrefix: text("Prefix for humanized tunnel passkey names.").meta({
    env: "TUNNEL_AUTH_PASSKEY_NAME_PREFIX",
  }),
  message: text("Verification email message.").meta({ env: "TUNNEL_AUTH_MESSAGE" }),
  sessionTtlSeconds: z.coerce
    .number<number>()
    .positive()
    .optional()
    .describe("Session lifetime in seconds.")
    .meta({ env: "TUNNEL_AUTH_SESSION_TTL" }),
  codeTtlSeconds: z.coerce
    .number<number>()
    .positive()
    .optional()
    .describe("One-time-code lifetime in seconds.")
    .meta({ env: "TUNNEL_AUTH_CODE_TTL" }),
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
  logoutRedirectPath: text("Same-origin path returned after logout.").meta({
    env: "TUNNEL_AUTH_LOGOUT_REDIRECT",
  }),
  publicDomain: text("Primary public tunnel domain.").meta({ env: "TUNNEL_PUBLIC_DOMAIN" }),
  publicDomains: textOrList("Additional public tunnel domains."),
  forwardHeaders: textOrList("Additional forwarded request header patterns.").meta({
    env: "TUNNEL_FORWARD_HEADERS",
    merge: "union",
  }),
  gatePaths: textOrList("Additional path prefixes requiring authentication.").meta({
    env: "TUNNEL_GATE_PATHS",
    merge: "union",
  }),
  jwtSecretName: text(
    "Databricks secret name for a UTF-8 signing key (at least 32 bytes) for Authorization: Bearer JWT bypass. Reads only configUtils' secret source using workspace authentication. Tries the tunnel subdomain's scope, then CONFIG_SECRET_SCOPE or the dash-tokenized project scope. Missing keys leave session authentication enabled without JWT bypass. Accepts HS256 JWTs with exp; malformed keys fail startup. Cannot combine with insecure.",
  ).meta({ env: JWT_SECRET_NAME_KEY }),
  insecure: z
    .boolean()
    .optional()
    .describe("Run without an authentication gate.")
    .meta({ env: "TUNNEL_INSECURE" }),
})
  .strict()
  .describe("Serializable authentication gate configuration.");

/** Gate configuration and optional in-process authorization and email callbacks. */
export type AuthGateConfig = z.input<typeof AuthGateConfigSchema> &
  Partial<Pick<PasswordlessAuthOptions, "sendCode" | "authorizeIdentity">>;

/** Resolved gate config with env fallbacks + defaults applied. */
export const ResolvedAuthGateConfigSchema = AuthGateConfigSchema.omit({
  sessionCutoff: true,
  restrictTo: true,
})
  .required()
  .extend({
    sessionCutoffMs: z
      .number()
      .finite()
      .nonnegative()
      .describe("Session invalidation cutoff in epoch milliseconds; zero disables the cutoff."),
    publicDomain: AuthGateConfigSchema.shape.publicDomain,
    jwtSecretName: AuthGateConfigSchema.shape.jwtSecretName,
    sqlitePath: AuthGateConfigSchema.shape.sqlitePath,
    schemaName: AuthGateConfigSchema.shape.schemaName,
  })
  .describe("Resolved authentication gate configuration with environment and defaults applied.");

export type ResolvedAuthGateConfig = z.output<typeof ResolvedAuthGateConfigSchema>;

const gateFields = AuthGateConfigSchema.shape;

/**
 * Exact-name tunnel sources and defaults applied by {@link resolveAuthGateConfig}.
 * Fields without an environment name declare `env: []` so the key is not derived.
 */
const AuthGateSourcesSchema = AuthGateConfigSchema.omit({
  sessionCutoff: true,
  restrictTo: true,
  jwtSecretName: true,
})
  .extend({
    allow: gateFields.allow.default([]),
    subject: gateFields.subject.default("Your verification code"),
    passkeys: gateFields.passkeys.default(true),
    message: gateFields.message.default("Your verification code is:"),
    // 30 days, the same window the cache-backed signing key is stored for.
    sessionTtlSeconds: gateFields.sessionTtlSeconds.default(KEY_TTL_SECONDS),
    codeTtlSeconds: gateFields.codeTtlSeconds.default(600),
    maxAttempts: gateFields.maxAttempts.default(5).meta({ env: [] }),
    logoutRedirectPath: gateFields.logoutRedirectPath.default("/"),
    publicDomains: gateFields.publicDomains.default([]).meta({ env: [] }),
    frpPublicDomain: FrpOptionsSchema.shape.publicDomain,
    forwardHeaders: gateFields.forwardHeaders.default([]),
    gatePaths: gateFields.gatePaths.default([]),
    insecure: gateFields.insecure.default(false),
  })
  .describe("Authentication gate sources resolved from exact tunnel configuration names.");

/** The machine-key name keeps the default dbx-tools configuration scope. */
const JwtSecretNameSchema = AuthGateConfigSchema.pick({ jwtSecretName: true });

/** Explicit gate fields, validated without callbacks or unrelated caller keys. */
const ExplicitAuthGateConfigSchema = AuthGateConfigSchema.strip();

/** Fallbacks for values with no static default. */
export interface AuthGateDefaults {
  /** Brand name used when none is configured; defaults to the shared brand context name. */
  brandName?: string;
}

/** Merge {@link AuthGateConfig} over env over defaults into a resolved config. */
export function resolveAuthGateConfig(
  config: AuthGateConfig,
  defaults: AuthGateDefaults = {},
): ResolvedAuthGateConfig {
  const explicit = ExplicitAuthGateConfigSchema.parse(config);
  const { restrictTo, ...sources } = explicit;
  const sourced = configUtils.resolveOpts(AuthGateSourcesSchema, sources, TUNNEL_CONFIG);
  if (restrictTo !== undefined && (sourced.insecure || restrictTo.length === 0)) {
    throw new Error("A restricted tunnel requires an active gate and at least one email pattern");
  }
  // A restricted route requires a verified mailbox, never machine-only authentication.
  const jwtSecretName =
    restrictTo === undefined
      ? configUtils.resolveOpts(JwtSecretNameSchema, explicit).jwtSecretName
      : undefined;
  if (jwtSecretName && sourced.insecure) {
    throw new Error("jwtSecretName cannot be combined with insecure tunnel access");
  }
  const storage = resolveAuthStorageConfig(sourced);
  const { frpPublicDomain, ...gate } = sourced;
  return {
    ...gate,
    allow: restrictTo ?? gate.allow,
    brandName: gate.brandName ?? defaults.brandName ?? defaultBrandContext.name,
    passkeyNamePrefix: gate.passkeyNamePrefix ?? projectUtils.name(),
    sessionCutoffMs: resolveSessionCutoff(explicit.sessionCutoff),
    logoutRedirectPath: normalizeLogoutRedirectPath(gate.logoutRedirectPath),
    publicDomains: [
      ...new Set(
        [gate.publicDomain, frpPublicDomain, ...gate.publicDomains].filter(
          (value): value is string => !!value,
        ),
      ),
    ],
    jwtSecretName,
    storage: storage.mode,
    sqlitePath: storage.sqlitePath,
    schemaName: storage.schemaName,
  };
}

/** Host-aware passwordless runtime shared by standalone and framework adapters. */
export interface AuthGateApi extends PasswordlessAuthRuntime {
  /** Whether these headers target a public host protected by this gate. */
  isProtectedHost(headers: Headers): boolean;
  /** Verify a machine-access JWT without asserting a user or Databricks identity. */
  verifyJwt?: (token: string) => Promise<boolean>;
}

/**
 * Read a named configuration secret once at startup and retain it only in the
 * verifier closure. Read only Databricks Secrets; similarly named environment
 * variables and local config values cannot replace the signing key. Try the
 * primary public domain's subdomain scope, then the default configuration scope.
 * Missing keys disable JWT bypass without disabling session authentication.
 */
export async function resolveJwtVerifier(
  config: Pick<ResolvedAuthGateConfig, "jwtSecretName" | "publicDomain" | "publicDomains">,
): Promise<AuthGateApi["verifyJwt"]> {
  if (config.jwtSecretName === undefined) return undefined;
  let secret: string | undefined;
  try {
    const domain = config.publicDomain ?? config.publicDomains[0];
    if (domain) {
      secret = await configUtils.resolveValueAsync(config.jwtSecretName, {
        sources: "secret",
        secretScope: new URL(authOrigin(domain)).hostname.split(".")[0],
      });
    }
    secret ??= await configUtils.resolveValueAsync(config.jwtSecretName, { sources: "secret" });
  } catch {
    // Configuration errors may contain source values; do not retain their cause.
    throw new Error("Unable to read the configured tunnel JWT signing key");
  }
  if (!secret) return undefined;
  const key = new TextEncoder().encode(secret);
  if (key.byteLength < 32) {
    throw new Error("The configured tunnel JWT signing key must contain at least 32 UTF-8 bytes");
  }
  return async (token) => {
    try {
      await jwtVerify(token, key, { algorithms: ["HS256"], requiredClaims: ["exp"] });
      return true;
    } catch {
      return false;
    }
  };
}

/** Construct the same passwordless gate for either the AppKit plugin or a standalone proxy. */
export async function createGateRuntimes(
  resolved: ResolvedAuthGateConfig,
  origins: readonly string[],
  key: Uint8Array,
  pool: Parameters<typeof createAuthStorage>[1],
  authorizeIdentity: AuthorizeIdentity = (email) =>
    looksLikeEmail(email) && matchesAllowlist(email, resolved.allow),
  sendCode: NonNullable<AuthGateConfig["sendCode"]> = defaultSendCode,
): Promise<Map<string, PasswordlessAuthRuntime>> {
  const runtimes = new Map<string, PasswordlessAuthRuntime>();
  try {
    for (const origin of new Set(origins)) {
      const hostname = new URL(origin).hostname.toLowerCase();
      if (runtimes.has(hostname)) continue;
      const storage = await createAuthStorage(resolved, pool);
      let runtime: PasswordlessAuthRuntime;
      try {
        runtime = await createPasswordlessAuth({
          storage,
          baseURL: origin,
          trustedOrigins: [origin],
          basePath: AUTH_BASE_PATH,
          appName: resolved.brandName,
          passkeys: resolved.passkeys,
          passkeyNamePrefix: resolved.passkeyNamePrefix,
          secret: Buffer.from(key).toString("base64url"),
          sessionTtlSeconds: resolved.sessionTtlSeconds,
          sessionCutoffMs: resolved.sessionCutoffMs,
          logoutRedirectPath: resolved.logoutRedirectPath,
          codeTtlSeconds: resolved.codeTtlSeconds,
          maxAttempts: resolved.maxAttempts,
          authorizeIdentity,
          sendCode,
          subject: resolved.subject,
          message: resolved.message,
        });
      } catch (error) {
        await storage.close();
        throw error;
      }
      runtimes.set(hostname, runtime);
    }
    return runtimes;
  } catch (error) {
    await Promise.allSettled([...runtimes.values()].map((runtime) => runtime.close()));
    throw error;
  }
}

/** Host-aware API shared by the in-process gate and the standalone proxy. */
export function gateApi(
  runtimes: ReadonlyMap<string, PasswordlessAuthRuntime>,
  verifyJwt?: AuthGateApi["verifyJwt"],
): AuthGateApi {
  const runtime = (headers?: Headers, request?: Request) => {
    const hostname = _authHostname(headers, request);
    return hostname ? runtimes.get(hostname) : runtimes.values().next().value;
  };
  return {
    basePath: AUTH_BASE_PATH,
    passkeysEnabled: [...runtimes.values()].some((entry) => entry.passkeysEnabled),
    ...(verifyJwt ? { verifyJwt } : {}),
    isProtectedHost: (headers) => {
      const hostname = _authHostname(headers);
      return hostname ? runtimes.has(hostname) : false;
    },
    handler: (request) =>
      runtime(request.headers, request)?.handler(request) ??
      Promise.resolve(new Response("Not Found", { status: 404 })),
    session: (headers) => runtime(headers)?.session(headers) ?? Promise.resolve(undefined),
    status: (headers) =>
      runtime(headers)?.status(headers) ??
      Promise.resolve({ authenticated: false, enabled: false, passkeysEnabled: false }),
    close: async () => {
      await Promise.all([...runtimes.values()].map((entry) => entry.close()));
    },
  };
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

/** Resolve the public origin used by Better Auth and passkeys. */
export function authOrigin(publicDomain?: string): string {
  const value = trimToNull(publicDomain);
  if (!value) return "http://localhost";
  if (/^https?:\/\//i.test(value)) return new URL(value).origin;
  const host = value.split("/")[0]!;
  const local = host === "localhost" || host.startsWith("localhost:");
  return `${local ? "http" : "https"}://${host}`;
}
