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
import { configUtils, projectUtils, string, positiveInt, boolean } from "@dbx-tools/core";
import { AUTH_BASE_PATH } from "@dbx-tools/shared-auth";
import { defaultBrandContext, parseList, trimToNull } from "@dbx-tools/shared-core";
import { jwtVerify } from "jose";
import { z } from "zod";
import { looksLikeEmail, matchesAllowlist } from "./allowlist.ts";
import { TUNNEL_CONFIG } from "./config.ts";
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
  jwtSecretName: text(
    "Databricks secret name for a UTF-8 signing key (at least 32 bytes) for Authorization: Bearer JWT bypass. Reads only configUtils' secret source using workspace authentication. Tries the tunnel subdomain's scope, then CONFIG_SECRET_SCOPE or the dash-tokenized project scope. Missing keys leave session authentication enabled without JWT bypass. Accepts HS256 JWTs with exp; malformed keys fail startup. Cannot combine with insecure.",
  ).meta({ env: JWT_SECRET_NAME_KEY }),
  insecure: z.boolean().optional().describe("Run without an authentication gate."),
})
  .strict()
  .describe("Serializable authentication gate configuration.");

/** Gate configuration and optional in-process authorization and email callbacks. */
export type AuthGateConfig = z.input<typeof AuthGateConfigSchema> &
  Partial<Pick<PasswordlessAuthOptions, "sendCode" | "authorizeIdentity">>;

/** Resolved gate config with env fallbacks + defaults applied. */
export const ResolvedAuthGateConfigSchema = AuthGateConfigSchema.omit({ sessionCutoff: true })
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
    storage: AuthStorageConfigSchema.shape.storage.parse(
      config.storage ?? configUtils.text("TUNNEL_AUTH_STORAGE", TUNNEL_CONFIG),
    ),
    sqlitePath: config.sqlitePath ?? configUtils.text("TUNNEL_AUTH_SQLITE_PATH", TUNNEL_CONFIG),
    schemaName: config.schemaName ?? configUtils.text("TUNNEL_AUTH_SCHEMA", TUNNEL_CONFIG),
  });
  const publicDomain = string(config.publicDomain, "TUNNEL_PUBLIC_DOMAIN", TUNNEL_CONFIG);
  const frpPublicDomain = configUtils.text("TUNNEL_FRP_PUBLIC_DOMAIN", TUNNEL_CONFIG);
  const brandName =
    string(config.brandName, "TUNNEL_AUTH_BRAND_NAME", TUNNEL_CONFIG) ?? DEFAULTS.brandName;
  const jwtSecretName = configUtils.string(
    AuthGateConfigSchema.shape.jwtSecretName.parse(config.jwtSecretName),
    JWT_SECRET_NAME_KEY,
  );
  const insecure = boolean(config.insecure, "TUNNEL_INSECURE", TUNNEL_CONFIG) ?? false;
  if (jwtSecretName && insecure) {
    throw new Error("jwtSecretName cannot be combined with insecure tunnel access");
  }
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
    jwtSecretName,
    insecure,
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
