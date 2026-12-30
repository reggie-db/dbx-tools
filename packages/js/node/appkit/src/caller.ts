/**
 * Resolves whose Databricks credential a tool or resolver runs with.
 *
 * An agent host stamps the authenticated request's user on its request context
 * under {@link MASTRA_USER_KEY}. That stamp follows detached and resumed turns,
 * where AppKit's async-local caller scope may be missing or belong to an older
 * request. {@link withCaller} reads the stamp, applies the declared
 * {@link CallerPolicy}, and reopens AppKit's caller scope, so sibling plugins
 * keep using AppKit's own user context. Callers without a stamp, such as HTTP
 * routes and AppKit agents, resolve through that ambient context.
 *
 * A user credential is never replaced by the service principal. When it is too
 * close to expiry or Databricks rejects it, the tool suspends until the same
 * user continues with a fresh request.
 *
 * @module
 */

import {
  AuthenticationError,
  type CallerContext,
  type ExecutionContext,
  getCallerContext,
  IdentityExpiredError,
  runInCallerContext,
  ServiceContext,
  type WorkspaceClient,
} from "@databricks/appkit";
import {
  accessTokenExpiresAt,
  REAUTH_REQUIRED_REASON,
  ReauthResumeDataSchema,
  type ReauthSuspendPayload,
  ReauthSuspendPayloadSchema,
} from "@dbx-tools/shared-core";

import { type IdentityMode, runAsServicePrincipal } from "./identity.ts";

/**
 * Request-context key holding the authenticated {@link CallerUser}. Mastra
 * reserves this key and drops it when it restores a persisted context, so a
 * resumed run only sees the resuming request's user.
 */
export const MASTRA_USER_KEY = "mastra__user";

/**
 * Request-context key recording which {@link CallerAuth} started a run. Unlike
 * the user it persists, so a run a user started is recognized after its
 * credential is gone and is never continued as the service principal.
 */
export const MASTRA_AUTH_MODE_KEY = "mastra__authMode";

/** Time kept in reserve on top of a tool's declared budget. */
export const CREDENTIAL_MARGIN_MS = 30_000;

/** Budget for a tool that declares none. */
export const DEFAULT_CALLER_BUDGET_MS = 60_000;

/**
 * Which credential an operation accepts.
 *
 * - `obo-required`: only the user's on-behalf-of credential.
 * - `obo-preferred`: the user's credential when the request has one, otherwise
 *   the service principal. An expired user credential still never falls back.
 * - `service-principal`: only the app's own credential.
 */
export type CallerPolicy = "obo-required" | "obo-preferred" | "service-principal";

/** Credential kind that backs a resolved caller. */
export type CallerAuth = "obo" | "service-principal";

/**
 * When a user credential stops being usable. The value is private and omitted
 * from JSON, so it cannot enter a workflow snapshot or a structured log.
 */
export class CredentialExpiry {
  readonly #expiresAt: number;

  constructor(expiresAt: number) {
    this.#expiresAt = expiresAt;
  }

  /** Whether the credential stays valid for `durationMs` from `now`. */
  covers(durationMs: number, now = Date.now()): boolean {
    return this.#expiresAt - now > durationMs;
  }

  toJSON(): undefined {
    return undefined;
  }
}

/** Authenticated user stamped on a request context at the HTTP boundary. */
export interface CallerUser {
  /** Identity that owns threads and caches, which can differ from the credential's identity. */
  id: string;
  /** AppKit context whose client carries the credential. */
  executionContext: ExecutionContext;
  /** Present for user credentials only. */
  expiry?: CredentialExpiry;
}

/** Minimal request context read by the resolver. */
export interface CallerRequestContext {
  get(key: string): unknown;
}

/** Tool execution context accepted by {@link withCaller}; Mastra's satisfies it. */
export interface CallerToolContext {
  requestContext?: CallerRequestContext;
  agent?: {
    suspend?(payload: ReauthSuspendPayload): Promise<unknown>;
    resumeData?: unknown;
    suspendPayload?: unknown;
  };
}

/** Options for {@link resolveCaller}. */
export interface ResolveCallerOptions {
  policy: CallerPolicy;
  /** App client used when AppKit has no service context, such as in a script. */
  serviceClient?: () => WorkspaceClient;
}

/** Credential selected for one operation. */
export interface ResolvedCaller {
  client: WorkspaceClient;
  auth: CallerAuth;
  /** Databricks identity of the credential. Undefined for a client outside AppKit. */
  userId?: string;
  /** Email of the signed-in user. Undefined for the service principal. */
  userEmail?: string;
  /** AppKit caller scope for a user credential. */
  callerContext?: CallerContext;
  expiry?: CredentialExpiry;
}

/** Options for {@link withCaller}. */
export interface WithCallerOptions extends ResolveCallerOptions {
  /** Tool name used in error messages. */
  tool: string;
  /**
   * Longest time the tool is expected to need its credential, or false when it
   * needs only the user's identity and works with an expired credential.
   */
  budgetMs?: number | false;
  /**
   * Whether the tool may run again after Databricks rejects the credential
   * partway through. Leave false for writes: they suspend only before starting.
   * A function is read at failure time, for calls that stop being repeatable
   * once a service accepts them.
   */
  replaySafe?: boolean | (() => boolean);
  /**
   * Identifiers of work a service already accepted, read when the credential is
   * rejected. They are stored with the suspension, and the continued call reads
   * them with {@link acceptedWork}.
   */
  accepted?: () => Record<string, string> | undefined;
  /** Clock used to compare the remaining lifetime with the budget. */
  now?: () => number;
}

/** Caller requirements a tool declares where it is registered. */
export type ToolCallerOptions = Partial<
  Pick<WithCallerOptions, "policy" | "budgetMs" | "replaySafe">
>;

/** The declared policy needs a user credential that this request cannot supply. */
export class ReauthRequiredError extends AuthenticationError {
  /** `missing` cannot be fixed by continuing the run, so it never suspends. */
  readonly trigger: ReauthSuspendPayload["trigger"] | "missing";

  constructor(trigger: ReauthRequiredError["trigger"], message: string) {
    super(message, { clientMessage: message });
    this.trigger = trigger;
  }
}

/** Databricks user or service-principal id behind an AppKit execution context. */
export function executionContextUserId(context: ExecutionContext): string {
  if ("principal" in context) return context.principal.userId;
  if ("userId" in context) return (context as { userId: string }).userId;
  return context.serviceUserId;
}

/** Credential kind behind an AppKit execution context. */
export function executionContextAuth(context: ExecutionContext): CallerAuth {
  return "principal" in context || "isUserContext" in context ? "obo" : "service-principal";
}

/** Map a configured identity mode to the policy its tools declare. */
export function callerPolicy(mode: IdentityMode): CallerPolicy {
  if (mode === "user") return "obo-required";
  return mode === "auto" ? "obo-preferred" : "service-principal";
}

/** Read when an execution context's user credential expires from the token it sends. */
export async function credentialExpiry(
  context: ExecutionContext,
  now = Date.now(),
): Promise<CredentialExpiry | undefined> {
  if (executionContextAuth(context) !== "obo") return undefined;
  const headers = new Headers();
  try {
    await context.client.authenticate(headers);
  } catch {
    // The call that needs the credential reports the failure; assume a short lifetime here.
  }
  return new CredentialExpiry(accessTokenExpiresAt(headers.get("authorization") ?? undefined, now));
}

/** Whether a client still has its methods; JSON restoration leaves a plain data object. */
function isLiveClient(client: unknown): client is WorkspaceClient {
  if (typeof client !== "object" || client === null) return false;
  return (
    Object.getPrototypeOf(client) !== Object.prototype ||
    Object.values(client).some((member) => typeof member === "function")
  );
}

function fromExecutionContext(
  context: ExecutionContext,
  expiry?: CredentialExpiry,
): ResolvedCaller {
  const auth = executionContextAuth(context);
  const userId = executionContextUserId(context);
  if (auth === "service-principal") return { client: context.client, auth, userId };
  const callerContext: CallerContext =
    "principal" in context
      ? context
      : {
          client: context.client,
          principal: { type: "user", userId },
          workspaceId: context.workspaceId,
        };
  const { userEmail } = callerContext.principal;
  return {
    client: context.client,
    auth,
    userId,
    callerContext,
    ...(userEmail ? { userEmail } : {}),
    ...(expiry ? { expiry } : {}),
  };
}

/**
 * Caller stamped on a request context, or undefined when there is no stamp.
 *
 * @throws ReauthRequiredError when a user was stamped but the credential did
 *   not survive, so the run cannot continue as anyone else.
 */
export function stampedCaller(
  requestContext: CallerRequestContext | undefined,
): ResolvedCaller | undefined {
  const user = requestContext?.get(MASTRA_USER_KEY) as Partial<CallerUser> | undefined;
  const context = user?.executionContext;
  if (context && isLiveClient(context.client)) return fromExecutionContext(context, user.expiry);
  const startedByUser = context
    ? executionContextAuth(context) === "obo"
    : requestContext?.get(MASTRA_AUTH_MODE_KEY) === "obo";
  if (!startedByUser) return undefined;
  throw new ReauthRequiredError(
    "expiring",
    "The signed-in user's Databricks credential is no longer available. Continue from a new request.",
  );
}

function stampedServiceCaller(
  requestContext: CallerRequestContext | undefined,
): ResolvedCaller | undefined {
  const user = requestContext?.get(MASTRA_USER_KEY) as Partial<CallerUser> | undefined;
  const context = user?.executionContext;
  return context && executionContextAuth(context) === "service-principal"
    ? fromExecutionContext(context)
    : undefined;
}

function ambientCaller(): ResolvedCaller | undefined {
  const context =
    getCallerContext() ?? (ServiceContext.isInitialized() ? ServiceContext.get() : undefined);
  return context ? fromExecutionContext(context) : undefined;
}

function serviceCaller(options: ResolveCallerOptions): ResolvedCaller | undefined {
  if (ServiceContext.isInitialized()) return fromExecutionContext(ServiceContext.get());
  const client = options.serviceClient?.();
  return client ? { client, auth: "service-principal" } : undefined;
}

/**
 * Select the credential `policy` allows: the stamped user first, then AppKit's
 * ambient context for callers without a stamp.
 *
 * @throws ReauthRequiredError when the policy cannot be satisfied.
 */
export function resolveCaller(
  requestContext: CallerRequestContext | undefined,
  options: ResolveCallerOptions,
): ResolvedCaller {
  if (options.policy === "service-principal") {
    const service = serviceCaller(options) ?? stampedServiceCaller(requestContext);
    if (service) return service;
    throw new AuthenticationError("The app's service-principal identity is not available");
  }
  // Mastra supplies an empty request context to direct tool calls, so a missing
  // stamp must still find AppKit's user before the policy considers the app.
  const caller = stampedCaller(requestContext) ?? ambientCaller();
  if (caller?.auth === "obo") return caller;
  if (options.policy === "obo-preferred") {
    const service = caller ?? serviceCaller(options);
    if (service) return service;
  }
  throw new ReauthRequiredError("missing", "Missing user workspace identity in request headers");
}

/**
 * Run `fn` in the scope of the resolved credential. AppKit turns a rejected
 * user credential inside a caller scope into `IdentityExpiredError`.
 */
export function runAsCaller<T>(caller: ResolvedCaller, fn: () => T): T {
  if (caller.callerContext) return runInCallerContext(caller.callerContext, fn);
  return getCallerContext() ? runAsServicePrincipal(fn) : fn();
}

/**
 * Whether a request failed with a 403 that reports an invalid token. AppKit reads a 403's
 * message and SDK body, while AI SDK model errors keep the response in these fields.
 */
function isInvalidTokenResponse(error: Error): boolean {
  const { statusCode, responseHeaders, responseBody } = error as Error & {
    statusCode?: number;
    responseHeaders?: Record<string, string>;
    responseBody?: string;
  };
  return (
    statusCode === 403 &&
    (/\berror="?invalid_token\b/i.test(responseHeaders?.["www-authenticate"] ?? "") ||
      /\binvalid (?:access )?token\b/i.test(responseBody ?? ""))
  );
}

/** Find a credential rejection behind wrapper errors. */
function isRejectedCredential(error: unknown): boolean {
  const seen = new Set<unknown>();
  for (
    let current = error;
    current instanceof Error && !seen.has(current);
    current = current.cause
  ) {
    if (current instanceof IdentityExpiredError || isInvalidTokenResponse(current)) return true;
    seen.add(current);
  }
  return false;
}

/** Identifiers the call saved through `accepted` before it paused, once the user continues it. */
export function acceptedWork(
  context: CallerToolContext | undefined,
): Record<string, string> | undefined {
  if (!ReauthResumeDataSchema.safeParse(context?.agent?.resumeData).success) return undefined;
  return ReauthSuspendPayloadSchema.safeParse(context?.agent?.suspendPayload).data?.accepted;
}

/**
 * Whether `error` means `caller`'s user credential expired or was rejected, so a
 * fresh credential could make the same call succeed.
 */
export async function isCredentialRejection(
  caller: ResolvedCaller,
  error: unknown,
): Promise<boolean> {
  if (caller.auth !== "obo") return false;
  if (error instanceof ReauthRequiredError) return error.trigger !== "missing";
  if (isRejectedCredential(error)) return true;
  // AppKit classifies a rejected credential only as it leaves a caller scope.
  return runAsCaller(caller, () => Promise.reject(error)).catch(isRejectedCredential);
}

/**
 * Run one tool call with the caller its policy allows.
 *
 * The call suspends through the host's native tool suspension when the user
 * credential cannot cover the declared budget, or when Databricks rejects it
 * and the tool is `replaySafe`. It then resolves to undefined and the host runs
 * the tool again after the user continues. A continued call passes the same
 * checks but fails instead of suspending again, so a credential that can never
 * cover the budget does not loop. Hosts that cannot suspend get the
 * {@link ReauthRequiredError}.
 */
export async function withCaller<T>(
  context: CallerToolContext | undefined,
  options: WithCallerOptions,
  fn: (caller: ResolvedCaller) => T | Promise<T>,
): Promise<T | undefined> {
  const continued = ReauthResumeDataSchema.safeParse(context?.agent?.resumeData).success;
  try {
    const caller = resolveCaller(context?.requestContext, options);
    if (continued && caller.auth !== "obo") {
      throw new ReauthRequiredError(
        "missing",
        `${options.tool} is waiting for the signed-in user's Databricks credential.`,
      );
    }
    const budgetMs = options.budgetMs ?? DEFAULT_CALLER_BUDGET_MS;
    if (
      budgetMs !== false &&
      caller.expiry?.covers(budgetMs + CREDENTIAL_MARGIN_MS, options.now?.()) === false
    ) {
      throw new ReauthRequiredError(
        "expiring",
        `The signed-in user's Databricks credential expires too soon to run ${options.tool}. Continue from a new request.`,
      );
    }
    try {
      return await runAsCaller(caller, async () => fn(caller));
    } catch (error) {
      const replaySafe =
        typeof options.replaySafe === "function" ? options.replaySafe() : options.replaySafe;
      if (caller.auth !== "obo" || !replaySafe || !isRejectedCredential(error)) throw error;
      throw new ReauthRequiredError(
        "rejected",
        `Databricks rejected the signed-in user's credential while running ${options.tool}. Continue from a new request.`,
      );
    }
  } catch (error) {
    const suspend = context?.agent?.suspend;
    if (
      continued ||
      !suspend ||
      !(error instanceof ReauthRequiredError) ||
      error.trigger === "missing"
    ) {
      throw error;
    }
    const accepted = error.trigger === "rejected" ? options.accepted?.() : undefined;
    await suspend(
      ReauthSuspendPayloadSchema.parse({
        reason: REAUTH_REQUIRED_REASON,
        trigger: error.trigger,
        ...(accepted ? { accepted } : {}),
      }),
    );
    return undefined;
  }
}
