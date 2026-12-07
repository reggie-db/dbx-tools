/**
 * Better Auth passwordless runtime with email OTP and passkeys.
 *
 * Callers provide authorization, delivery, storage, origin, and secret. Better
 * Auth owns users, OTP verification records, sessions, rate limits, passkey
 * credentials, and their native HTTP routes.
 *
 * @module
 */

import { passkey } from "@better-auth/passkey";
import { type AuthStatus, SESSION_COOKIE_NAME } from "@dbx-tools/shared-auth";
import { auth as sharedAuth } from "@dbx-tools/shared-auth";
import { log, isDatabricksAppAddress, isDatabricksAppEnv, toError } from "@dbx-tools/shared-core";
import { APIError, betterAuth, type BetterAuthOptions } from "better-auth";
import { emailOTP } from "better-auth/plugins";

import type { AuthStorage } from "./auth-storage.ts";
import { migrateAuth } from "./auth-storage.ts";

const logger = log.logger("auth");

/** Decide whether a normalized email address may create or use an account. */
export type AuthorizeIdentity = (email: string) => boolean | Promise<boolean>;

/** Copy and expiry metadata shared by authentication email renderers. */
export interface AuthEmailCopy {
  message: string;
  codeTtlSeconds: number;
}

/** Complete branding and copy metadata passed to authentication email delivery. */
export interface AuthEmailOptions extends AuthEmailCopy {
  subject: string;
  brandName: string;
}

/** Storage, origin, policy, delivery, and expiry settings for passwordless authentication. */
export interface PasswordlessAuthOptions {
  storage: AuthStorage;
  baseURL: string;
  /** Additional configured browser origins accepted by Better Auth. */
  trustedOrigins?: readonly string[];
  basePath?: string;
  appName: string;
  /** Whether WebAuthn passkeys are enabled. Defaults to true. */
  passkeys?: boolean;
  /** Prefix added before the humanized hostname in the WebAuthn display name. */
  passkeyNamePrefix?: string;
  secret: string;
  sessionCookieName?: string;
  /** Same-origin path returned after logout. Defaults to `/`. */
  logoutRedirectPath?: string;
  sessionTtlSeconds: number;
  sessionCutoffMs?: number;
  codeTtlSeconds: number;
  maxAttempts: number;
  authorizeIdentity: AuthorizeIdentity;
  sendCode(email: string, code: string, options: AuthEmailOptions): Promise<void>;
  subject?: string;
  message?: string;
}

/** Initialized passwordless HTTP handler, session reader, and storage lifecycle. */
export interface PasswordlessAuthRuntime {
  readonly basePath: string;
  readonly passkeysEnabled: boolean;
  handler(request: Request): Promise<Response>;
  session(headers: Headers): Promise<string | undefined>;
  status(headers: Headers): Promise<AuthStatus>;
  close(): Promise<void>;
}

/** Create the passwordless authentication runtime and its storage lifecycle. */
export async function createPasswordlessAuth(
  config: PasswordlessAuthOptions,
): Promise<PasswordlessAuthRuntime> {
  const origin = new URL(config.baseURL).origin;
  const trustedOrigins = [
    ...new Set([origin, ...(config.trustedOrigins ?? []).map((value) => new URL(value).origin)]),
  ];
  const allowDatabricksAppOrigins = isDatabricksAppEnv();
  const rpID = new URL(origin).hostname;
  const passkeysEnabled = config.passkeys ?? true;
  const passkeyNamePrefix = config.passkeyNamePrefix ?? config.appName;
  const basePath = config.basePath ?? "/api/auth";
  const logoutRedirectPath = normalizeLogoutRedirectPath(config.logoutRedirectPath);
  const emailOptions: AuthEmailOptions = {
    subject: config.subject ?? "Your verification code",
    brandName: config.appName,
    message: config.message ?? "Your verification code is:",
    codeTtlSeconds: config.codeTtlSeconds,
  };

  const options = {
    appName: config.appName,
    baseURL: origin,
    basePath,
    database: config.storage.database,
    secret: config.secret,
    trustedOrigins: (request?: Request) => {
      const requestOrigin = request?.headers.get("origin");
      return request &&
        requestOrigin &&
        hasTrustedRequestOrigin(request, trustedOrigins, allowDatabricksAppOrigins)
        ? [...trustedOrigins, new URL(requestOrigin).origin]
        : trustedOrigins;
    },
    session: {
      expiresIn: config.sessionTtlSeconds,
      updateAge: Math.min(24 * 60 * 60, config.sessionTtlSeconds),
    },
    verification: {
      storeIdentifier: "hashed",
      storeInDatabase: true,
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 15 * 60,
      max: 10,
      customRules: {
        "/email-otp/send-verification-otp": { window: 15 * 60, max: 5 },
        "/sign-in/email-otp": { window: 15 * 60, max: 10 },
      },
    },
    advanced: {
      useSecureCookies: origin.startsWith("https://"),
      ipAddress: {
        ipAddressHeaders: ["x-real-ip"],
        disableIpTracking: false,
      },
      cookies: {
        session_token: {
          name: config.sessionCookieName ?? SESSION_COOKIE_NAME,
          attributes: {
            httpOnly: true,
            sameSite: "lax",
            secure: origin.startsWith("https://"),
            path: "/",
          },
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user: { email: string }) => {
            if (!(await config.authorizeIdentity(normalizeEmail(user.email)))) {
              throw new APIError("FORBIDDEN", { message: "Identity is not authorized" });
            }
            return { data: user };
          },
        },
      },
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: config.codeTtlSeconds,
        allowedAttempts: config.maxAttempts,
        storeOTP: "hashed",
        async sendVerificationOTP({ email, otp, type }) {
          if (type !== "sign-in") return;
          const address = normalizeEmail(email);
          if (!(await config.authorizeIdentity(address))) {
            // Accept any address and fail SILENTLY for one not on the allow-list:
            // the request still returns 200 (so the gate never reveals who is
            // allowed), and no code is sent. Logged at debug for diagnostics, not
            // as a warning — an unknown address hitting the login page is normal.
            logger.debug("verification code suppressed: identity not authorized", {
              email: address,
            });
            return;
          }
          logger.info("sending verification code", { email: address });
          void config.sendCode(address, otp, emailOptions).catch((error: unknown) => {
            logger.error("verification email failed", {
              email: address,
              error: toError(error),
            });
          });
        },
      }),
      ...(passkeysEnabled
        ? [
            passkey({
              rpID,
              rpName: sharedAuth.passkeyDisplayName(passkeyNamePrefix, rpID) ?? config.appName,
              origin,
              authenticatorSelection: {
                residentKey: "preferred",
                userVerification: "preferred",
              },
              registration: { requireSession: true },
            }),
          ]
        : []),
    ] as const,
  } satisfies BetterAuthOptions;

  const storage = await migrateAuth(options, config.storage);
  logger.info("storage ready", { kind: storage.kind, path: storage.path });
  const auth = betterAuth({ ...options, database: storage.database });

  const session = async (headers: Headers): Promise<string | undefined> => {
    const current = await auth.api.getSession({ headers });
    const email = normalizeEmail(current?.user.email);
    const createdAt = current?.session.createdAt;
    const createdAtMs = createdAt ? new Date(createdAt).getTime() : Number.NaN;
    if (config.sessionCutoffMs && !(createdAtMs >= config.sessionCutoffMs)) return undefined;
    if (!email || !(await config.authorizeIdentity(email))) return undefined;
    return email;
  };

  const handleCompatibilityRoute = async (request: Request): Promise<Response | undefined> => {
    const path = new URL(request.url).pathname;
    if (path === `${basePath}/status`) {
      const email = await session(request.headers);
      return jsonResponse({
        authenticated: Boolean(email),
        ...(email ? { email } : {}),
        enabled: true,
        passkeysEnabled,
        ...(passkeysEnabled ? { passkeyNamePrefix } : {}),
      });
    }
    // OTP send + verify go straight to better-auth's native emailOTP endpoints
    // (`/email-otp/send-verification-otp`, `/sign-in/email-otp`); there is no
    // compatibility wrapper for them. Failures there are logged by the plugin's
    // sendVerificationOTP hook, not swallowed behind an always-ok response.
    if (
      path === `${basePath}/logout` &&
      !hasTrustedRequestOrigin(request, trustedOrigins, allowDatabricksAppOrigins)
    ) {
      return jsonResponse({ code: "INVALID_ORIGIN", message: "Invalid origin" }, 403);
    }
    if (path === `${basePath}/logout` && request.method === "POST") {
      const response = await auth.api.signOut({
        headers: request.headers,
        asResponse: true,
      });
      return compatibilityResponse(response, { ok: response.ok, redirectTo: logoutRedirectPath });
    }
    if (path === `${basePath}/logout` && request.method === "GET") {
      const response = await auth.api.signOut({
        headers: request.headers,
        asResponse: true,
      });
      return redirectResponse(response, logoutRedirectPath);
    }
    return undefined;
  };

  return {
    basePath,
    passkeysEnabled,
    handler: async (request) => {
      if (!hasTrustedRequestOrigin(request, trustedOrigins, allowDatabricksAppOrigins)) {
        return jsonResponse({ code: "INVALID_ORIGIN", message: "Invalid origin" }, 403);
      }
      return (await handleCompatibilityRoute(request)) ?? auth.handler(request);
    },
    session,
    status: async (headers) => {
      const email = await session(headers);
      return {
        authenticated: Boolean(email),
        ...(email ? { email } : {}),
        enabled: true,
        passkeysEnabled,
        ...(passkeysEnabled ? { passkeyNamePrefix } : {}),
      };
    },
    close: () => storage.close(),
  };
}

/** Restrict logout redirects to one same-origin application path. */
export function normalizeLogoutRedirectPath(value: string | undefined): string {
  const path = value?.trim();
  return path?.startsWith("/") && !path.startsWith("//") && !path.includes("\\") ? path : "/";
}

function normalizeEmail(email: string | undefined): string {
  return email?.trim().toLowerCase() ?? "";
}

function hasTrustedRequestOrigin(
  request: Request,
  trustedOrigins: readonly string[],
  allowDatabricksAppOrigins: boolean,
): boolean {
  const candidate = request.headers.get("origin") ?? request.headers.get("referer");
  if (!candidate) return true;
  try {
    const url = new URL(candidate);
    return (
      trustedOrigins.includes(url.origin) ||
      (allowDatabricksAppOrigins && isDatabricksAppAddress(url))
    );
  } catch {
    return false;
  }
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function compatibilityResponse(response: Response, body: unknown): Response {
  const headers = new Headers({ "content-type": "application/json" });
  for (const cookie of response.headers.getSetCookie()) headers.append("set-cookie", cookie);
  return new Response(JSON.stringify(body), { status: 200, headers });
}

function redirectResponse(response: Response, location: string): Response {
  const headers = new Headers({ location });
  for (const cookie of response.headers.getSetCookie()) headers.append("set-cookie", cookie);
  return new Response(null, { status: 303, headers });
}
