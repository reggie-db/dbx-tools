/**
 * Express-layer plumbing for the Mastra plugin: a `MastraServer` that
 * stamps the per-request `RequestContext` and a scoped native API gate.
 *
 * @module
 */

import { getExecutionContext } from "@databricks/appkit";
import { openEventStream, requestUserEmail, requestUserId, writeEvent } from "@dbx-tools/appkit";
import {
  log,
  toError,
  id,
  parseCookies,
  type Logger,
  sequence,
  toIdentifierWithOptions,
  trimToNull,
  getAccessTokenScopes,
  isRecord,
} from "@dbx-tools/shared-core";
import {
  MLFLOW_TRACE_ID_HEADER,
  THREAD_ID_HEADER,
  THREAD_ID_QUERY,
  isStaleMastraResumeError,
} from "@dbx-tools/shared-mastra";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { MastraServer as ExpressMastraServer } from "@mastra/express";
import { trace } from "@opentelemetry/api";
import type express from "express";

import {
  activeChatTracingOptions,
  recordActiveTraceAuth,
  recordActiveTraceUser,
} from "./_telemetry.ts";
import {
  attributedUserId,
  DATABRICKS_OAUTH_SCOPES_KEY,
  MASTRA_AUTH_MODE_KEY,
  MASTRA_REQUEST_ID_KEY,
  MASTRA_USER_EMAIL_KEY,
  MASTRA_USER_KEY,
  MASTRA_USER_NAME_KEY,
  type MastraPluginConfig,
  type User,
} from "./config.ts";
import {
  FOLLOW_UP_NATIVE_QUESTIONS_KEY,
  FOLLOW_UP_RUN_ID_KEY,
  FOLLOW_UP_USER_TEXT_KEY,
} from "./follow-up-suggestions.ts";
import { initializeRequestMlflowTraceInfo } from "./mlflow.ts";
import {
  MASTRA_APPLICATION_USER_KEY,
  MASTRA_MCP_APPROVAL_RUN_KEY,
  MASTRA_ORIGIN_KEY,
} from "./request-context.ts";
import {
  extractAiDecideObjective,
  extractModelOverride,
  MASTRA_AI_DECIDE_OBJECTIVE_KEY,
  MASTRA_MODEL_OVERRIDE_KEY,
  MASTRA_RESOLVED_MODEL_KEY,
  MASTRA_SMART_ROUTER_INPUT_KEY,
  resolveServingConfig,
} from "./serving.ts";
import { MASTRA_MLFLOW_TRACE_ID_KEY, stripUntrustedTraceParts } from "./trace-message.ts";
/**
 * OpenTelemetry's sentinel for "no valid trace" - 32 zero hex chars.
 * `trace.getActiveSpan()` returns a non-recording span with this id
 * when no SDK is registered, which must never be surfaced as a trace to
 * attach feedback to.
 */
const logger = log.logger("mastra/server");
const INVALID_TRACE_ID = "0".repeat(32);
const TRUSTED_REQUEST_CONTEXT_KEYS = [
  MASTRA_APPLICATION_USER_KEY,
  MASTRA_MCP_APPROVAL_RUN_KEY,
  MASTRA_MLFLOW_TRACE_ID_KEY,
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  MASTRA_USER_KEY,
  MASTRA_USER_NAME_KEY,
  MASTRA_USER_EMAIL_KEY,
  MASTRA_AUTH_MODE_KEY,
  MASTRA_REQUEST_ID_KEY,
  MASTRA_ORIGIN_KEY,
  DATABRICKS_OAUTH_SCOPES_KEY,
  MASTRA_MODEL_OVERRIDE_KEY,
  MASTRA_RESOLVED_MODEL_KEY,
  MASTRA_SMART_ROUTER_INPUT_KEY,
  FOLLOW_UP_USER_TEXT_KEY,
  FOLLOW_UP_NATIVE_QUESTIONS_KEY,
  FOLLOW_UP_RUN_ID_KEY,
] as const;

/** Remove browser-supplied values for fields owned by trusted server middleware. */
export function clearTrustedRequestContext(requestContext: RequestContext): void {
  for (const key of TRUSTED_REQUEST_CONTEXT_KEYS) {
    requestContext.deleteRaw(key);
  }
}

/** Resolve the canonical browser origin from standard proxy and browser headers. */
export function requestOrigin(req: express.Request): string | undefined {
  for (const value of [req.get("origin"), req.get("referer")]) {
    if (!value) continue;
    try {
      const url = new URL(value);
      if (url.protocol === "http:" || url.protocol === "https:") return url.origin;
    } catch {
      // Continue to proxy headers.
    }
  }
  const host = req.get("x-forwarded-host")?.split(",", 1)[0]?.trim() || req.get("host")?.trim();
  if (!host) return undefined;
  const protocol =
    req.get("x-forwarded-proto")?.split(",", 1)[0]?.trim() || req.protocol || "https";
  if (protocol !== "http" && protocol !== "https") return undefined;
  try {
    return new URL(`${protocol}://${host}`).origin;
  } catch {
    return undefined;
  }
}

/**
 * Who a turn is ATTRIBUTED to, independent of which Databricks credential runs
 * its calls. Supplied by the HTTP middleware from the forwarded user headers so
 * that in `service-principal` mode - where every request shares the app SP's
 * client - the memory thread, per-user cache namespace, and trace metadata
 * still key off the real caller. Ignored in an OBO (user) context, whose own
 * user id / email are authoritative.
 */
export interface AttributedIdentity {
  /** Forwarded `x-forwarded-user` id, used when the client is the service principal. */
  userId?: string | undefined;
  /** Forwarded `x-forwarded-email`, used for trace metadata under the service principal. */
  email?: string | undefined;
}

/**
 * Stamp the AppKit user (plus the resource id and trace metadata) onto
 * `requestContext`.
 *
 * Split out of {@link MastraServer} because the HTTP middleware is not the only
 * caller that needs it: an out-of-band turn from another plugin route or a
 * scheduled job drives `agent.generate` directly, and without this stamp every
 * user-scoped tool - `ask_genie` above all - fails with "invoke the tool from an
 * agent turn served by the mastra plugin". Those callers build a context with
 * {@link createRequestContext} instead of a request.
 *
 * The Databricks credential always comes from the ambient execution context;
 * `attributed` only changes WHO the turn is attributed to when that context is
 * the service principal (see {@link AttributedIdentity}).
 *
 * Idempotent: returns immediately when the user and resource id are already
 * present, so the middleware can call it over a context another layer stamped.
 */
export async function stampRequestContextUser(
  requestContext: RequestContext,
  attributed: AttributedIdentity = {},
): Promise<void> {
  if ([MASTRA_USER_KEY, MASTRA_RESOURCE_ID_KEY].every((key) => requestContext.get(key))) return;
  requestContext.set(MASTRA_APPLICATION_USER_KEY, attributed.userId ?? attributed.email ?? null);
  const executionContext = getExecutionContext();
  void initializeRequestMlflowTraceInfo(executionContext.client);
  const isUserContext = "isUserContext" in executionContext;
  // The Databricks CREDENTIAL is always the ambient execution context's client
  // (OBO in a user context, the service principal otherwise). WHO the turn is
  // attributed to can differ: in `service-principal` mode every request shares
  // the SP client, but the forwarded user id must still key the memory thread
  // and the per-user cache namespace so two callers don't share a conversation.
  const user: User = {
    id: attributedUserId(executionContext, attributed.userId),
    executionContext,
  };
  requestContext.set(MASTRA_USER_KEY, user);
  requestContext.set(MASTRA_RESOURCE_ID_KEY, user.id);
  requestContext.set(MASTRA_AUTH_MODE_KEY, isUserContext ? "obo" : "service-principal");
  // AppKit's `UserContext` surfaces display name / email only on
  // OBO requests. Service-context calls (background tasks, server
  // start-up) leave these undefined and we skip the stamp so
  // downstream trace metadata stays absent rather than empty. In
  // `service-principal` mode the forwarded email still identifies the caller,
  // so it is used for trace metadata even though the client is the SP.
  let userName: string | undefined;
  let email: string | undefined = attributed.email;
  if (isUserContext) {
    userName = executionContext.userName;
    email = executionContext.userEmail ?? email;
  } else if (process.env.NODE_ENV === "development") {
    const currentUser = await executionContext.client.currentUser.me({});
    userName = currentUser?.userName;
    email = currentUser?.emails?.filter((email) => email.primary).find((email) => email.value)
      ?.value as string;
  }
  if (userName) {
    requestContext.set(MASTRA_USER_NAME_KEY, userName);
  }
  if (email) {
    requestContext.set(MASTRA_USER_EMAIL_KEY, email);
  }
}

/**
 * Build the `RequestContext` a NON-HTTP agent turn needs.
 *
 * Everything Mastra's tools read off the context is stamped the same way the
 * request middleware stamps it - the AppKit user (so `ask_genie` and the model
 * resolver can mint user-scoped tokens), the memory thread / resource pair, and
 * a request id so the turn's spans join up in traces. The result is passed as
 * `requestContext` to `agent.generate` / `agent.stream`.
 *
 * This gives an out-of-band turn the same data and tool capability as a chat
 * turn.
 */
export async function createRequestContext(
  options: { threadId?: string; resourceId?: string; requestId?: string } = {},
): Promise<RequestContext> {
  const requestContext = new RequestContext();
  await stampRequestContextUser(requestContext);
  if (options.threadId) requestContext.set(MASTRA_THREAD_ID_KEY, options.threadId);
  // Stamped AFTER the user so an explicit resource id wins over the ambient
  // identity `stampRequestContextUser` defaulted to.
  if (options.resourceId) requestContext.set(MASTRA_RESOURCE_ID_KEY, options.resourceId);
  requestContext.set(MASTRA_REQUEST_ID_KEY, options.requestId ?? id());
  return requestContext;
}

/**
 * `@mastra/express` subclass that stamps `RequestContext` with the
 * AppKit user, resource id, and a thread id backed by an HTTP-only
 * session cookie (`appkit_<plugin-name>_session_id`).
 */
export class MastraServer extends ExpressMastraServer {
  private log: Logger;
  /**
   * Whether to stamp the MLflow trace-id header on responses.
   */
  private mlflowFeedback: boolean;

  constructor(
    private config: MastraPluginConfig,
    feedback: { mlflowFeedback: boolean },
    ...args: ConstructorParameters<typeof ExpressMastraServer>
  ) {
    super(...args);
    this.log = log.logger(config);
    this.mlflowFeedback = feedback.mlflowFeedback;
  }

  override registerAuthMiddleware(): void {
    super.registerAuthMiddleware();
    this.app.use(async (req, res, next) => {
      const requestContext = res.locals.requestContext! as RequestContext;
      clearTrustedRequestContext(requestContext);
      const tracingOptions = activeChatTracingOptions(undefined);
      if (tracingOptions?.traceId) {
        requestContext.setRaw(MASTRA_MLFLOW_TRACE_ID_KEY, `tr-${tracingOptions.traceId}`);
      }
      // AppKit parses JSON before this adapter. MCP validates the parsed body
      // against a strict JSON-RPC envelope, so never add chat-only fields to it.
      if (isRecord(req.body) && (AGENT_CHAT.test(req.path) || AGENT_INFERENCE.test(req.path))) {
        if ("messages" in req.body) req.body.messages = stripUntrustedTraceParts(req.body.messages);
        req.body.tracingOptions = tracingOptions;
      }
      await this.configureRequestContextUser(req, requestContext);
      this.configureRequestContextThreadId(req, res, requestContext);
      this.configureRequestContextModelOverride(req, requestContext);
      this.configureRequestContextSmartRouterInput(req, requestContext);
      this.configureRequestContextRequestId(req, res, requestContext);
      this.configureRequestContextOrigin(req, requestContext);
      this.configureRequestContextScopes(req, requestContext);

      this.configureMlflowTraceId(res);
      this.log.debug("auth:middleware", {
        method: req.method,
        path: req.path,
        requestId: requestContext.get(MASTRA_REQUEST_ID_KEY),
        threadId: requestContext.get(MASTRA_THREAD_ID_KEY),
        resourceId: requestContext.get(MASTRA_RESOURCE_ID_KEY),
        userName: requestContext.get(MASTRA_USER_NAME_KEY),
        userEmail: requestContext.get(MASTRA_USER_EMAIL_KEY),
        modelOverride: requestContext.get(
          // imported below; logged so a misrouted request shows
          // up alongside its model selection in `LOG_LEVEL=debug`.
          "mastra__model_override",
        ),
      });
      next();
    });
  }

  async configureRequestContextUser(req: express.Request, requestContext: RequestContext) {
    // Pass the forwarded caller identity so `service-principal` mode still keys
    // memory / cache / traces per user even though the client is the app SP.
    // In an OBO context these are ignored in favor of the context's own user.
    await stampRequestContextUser(requestContext, {
      userId: requestUserId(req),
      email: requestUserEmail(req),
    });
    const user = requestContext.get(MASTRA_USER_KEY) as User | undefined;
    if (user) {
      recordActiveTraceAuth("isUserContext" in user.executionContext ? "obo" : "service-principal");
    }
    const traceUser = [
      requestContext.get(MASTRA_USER_EMAIL_KEY),
      requestContext.get(MASTRA_USER_NAME_KEY),
      requestContext.get(MASTRA_RESOURCE_ID_KEY),
    ].find((value): value is string => typeof value === "string" && value.trim().length > 0);
    recordActiveTraceUser(traceUser);
  }

  /** Stamp the public browser origin so plugin tools can return canonical app links. */
  configureRequestContextOrigin(req: express.Request, requestContext: RequestContext): void {
    const origin = requestOrigin(req);
    if (origin) requestContext.set(MASTRA_ORIGIN_KEY, origin);
  }

  /**
   * Stamp a per-request id and echo it on the response so an upstream
   * proxy / curl client / browser-side log line can pair its view of
   * the request with the matching trace span. Reuses `X-Request-Id`
   * when the upstream already supplies one so multi-hop traces stay
   * joined; otherwise mints a UUIDv4.
   *
   * The id is surfaced as `mastra__requestId` span metadata via
   * {@link TRACE_REQUEST_CONTEXT_KEYS} and as the `X-Request-Id`
   * response header so dev tools can copy it from either side.
   */
  configureRequestContextRequestId(
    req: express.Request,
    res: express.Response,
    requestContext: RequestContext,
  ) {
    if (requestContext.get(MASTRA_REQUEST_ID_KEY)) return;
    const headerValue = req.headers["x-request-id"];
    const upstream = Array.isArray(headerValue) ? headerValue[0] : headerValue;
    const requestId = upstream?.trim() || id();
    requestContext.set(MASTRA_REQUEST_ID_KEY, requestId);
    res.setHeader("X-Request-Id", requestId);
  }

  /**
   * Stamp OAuth scopes from the forwarded access token on
   * {@link DATABRICKS_OAUTH_SCOPES_KEY} for workspace mount gating.
   */
  configureRequestContextScopes(req: express.Request, requestContext: RequestContext) {
    const scopes = [
      ...sequence(getAccessTokenScopes(req), getAccessTokenScopes(req, "authorization")).distinct(),
    ];
    requestContext.set(DATABRICKS_OAUTH_SCOPES_KEY, scopes);
  }

  /**
   * Stamp the turn's MLflow trace id on the response so the chat client
   * can attach thumbs / comment feedback to it later. MLflow derives
   * its trace id from the OpenTelemetry trace id (`tr-<hex>`), and every
   * Mastra span for this request inherits the ambient OTel context (see
   * `observability.ts`), so the active span's trace id here is the id
   * MLflow will record for the turn.
   *
   * No-op unless feedback is enabled, and when no live OTel span is
   * active (e.g. the OTLP SDK isn't registered): in that case the header
   * is simply absent and the client hides feedback for that message,
   * degrading gracefully rather than emitting a bogus trace id.
   */
  configureMlflowTraceId(res: express.Response) {
    if (!this.mlflowFeedback || res.headersSent) return;
    if (res.getHeader(MLFLOW_TRACE_ID_HEADER)) return;
    const traceId = trace.getActiveSpan()?.spanContext().traceId;
    if (!traceId || traceId === INVALID_TRACE_ID) return;
    res.setHeader(MLFLOW_TRACE_ID_HEADER, `tr-${traceId}`);
  }

  /**
   * Resolve the thread id this request targets and pin it on
   * `RequestContext` (consumed by the agent stream for persistence and
   * by native memory routes). Resolution order:
   *
   *   1. A client-supplied thread id (the thread-selection header /
   *      `?threadId=` query). This is how the chat UI references a
   *      specific conversation among the many a user owns - it picks a
   *      thread id from the `/threads` listing (or mints one for a new
   *      conversation) and stamps it here. The id is scoped to the
   *      caller's resource by the recall / list routes, so a client
   *      can only ever read or write its own threads.
   *   2. The per-session cookie (`appkit_<plugin-name>_session_id`),
   *      minted on first contact. This is the default single-thread
   *      fallback for clients that don't manage threads explicitly, so
   *      existing embeds keep one stable conversation per session with
   *      no client changes.
   */
  configureRequestContextThreadId(
    req: express.Request,
    res: express.Response,
    requestContext: RequestContext,
  ) {
    if (requestContext.get(MASTRA_THREAD_ID_KEY)) return;
    const requested = this.readRequestedThreadId(req);
    if (requested) {
      requestContext.set(MASTRA_THREAD_ID_KEY, requested);
      return;
    }
    const cookies = parseCookies(req.headers.cookie);
    const cookieName = toIdentifierWithOptions(
      { delimiter: "_", distinct: true },
      "appkit",
      this.config.name!,
      "sessionId",
    );
    let sessionId = cookies[cookieName];
    if (!sessionId) {
      sessionId = id();
      res.cookie(cookieName, sessionId, {
        httpOnly: true,
        sameSite: "lax",
        secure: req.secure,
        path: "/",
      });
    }
    requestContext.set(MASTRA_THREAD_ID_KEY, sessionId);
  }

  /**
   * Read the client-selected thread id from the request, preferring
   * the thread-selection header over the `?threadId=` query. Returns
   * `null` when neither carries a non-empty value so the caller falls
   * back to the session cookie.
   */
  private readRequestedThreadId(req: express.Request): string | null {
    const headerValue = req.headers[THREAD_ID_HEADER];
    const queryValue = req.query[THREAD_ID_QUERY];
    return (
      trimToNull(Array.isArray(headerValue) ? headerValue[0] : headerValue) ??
      trimToNull(Array.isArray(queryValue) ? queryValue[0] : queryValue)
    );
  }

  configureRequestContextModelOverride(req: express.Request, requestContext: RequestContext) {
    // Per-request model override: only honored when the plugin
    // opts in (default). Sources, in priority order, are
    // `X-Mastra-Model` header, `?model=` query, and `model` /
    // `modelId` body field; see `serving.ts`.
    const serving = resolveServingConfig(this.config);
    if (serving.allowOverride) {
      const override = extractModelOverride({
        headers: req.headers as Record<string, string | string[] | undefined>,
        query: req.query as Record<string, unknown>,
        body: req.body,
      });
      if (override) requestContext.set(MASTRA_MODEL_OVERRIDE_KEY, override);
    }
    const aiDecideObjective = extractAiDecideObjective({
      headers: req.headers as Record<string, string | string[] | undefined>,
    });
    if (aiDecideObjective) {
      requestContext.set(MASTRA_AI_DECIDE_OBJECTIVE_KEY, aiDecideObjective);
    }
  }

  /** Preserve the parsed request body for task-aware Smart Router selection. */
  configureRequestContextSmartRouterInput(
    req: express.Request,
    requestContext: RequestContext,
  ): void {
    if (req.body !== undefined) requestContext.set(MASTRA_SMART_ROUTER_INPUT_KEY, req.body);
  }
}

/** Inputs for {@link isMastraRequestAllowed}. */
export interface MastraApiGateOptions {
  /** `config.apiAccess`; `"full"` short-circuits to allow everything. */
  access: "scoped" | "full";
  /** Exact mount-relative path of the built-in MCP endpoint, or null when disabled. */
  mcpPath: string | null;
  /** Native MCP server ids registered on the hosted Mastra instance. */
  mcpServerIds?: ReadonlySet<string>;
}

/**
 * Mount-relative agent inference paths (`/agents/:id/<verb>...`). Matched
 * by prefix on the verb so future variants (`streamVNext`, `stream/vnext`,
 * `generateVNext`) stay covered without a code change.
 *
 * Covers the plain inference verbs (`stream` / `generate` / `network`) plus
 * the human-in-the-loop resume verbs a paused `requireApproval` tool needs
 * to continue: `approve-tool-call` / `decline-tool-call` (streaming, and via
 * prefix their `-generate` non-streaming variants), the `-network-` variants,
 * and `resume-stream` (covers `resume-stream-until-idle`). Without these an
 * approval-gated tool (e.g. `send_email`) can be requested but never approved
 * from the browser - the resume `POST` 403s under scoped mode. Together with
 * the resource-scoped memory mutations below, these are the only stock Mastra
 * writes the browser client can make.
 */
const AGENT_INFERENCE =
  /^\/agents\/[^/]+\/(stream|generate|network|resume-stream|approve-tool-call|decline-tool-call|approve-network-tool-call|decline-network-tool-call)/i;

/** Mount-relative read-only agent metadata (`/agents`, `/agents/:id`). */
const AGENT_METADATA = /^\/agents(\/[^/]+)?$/;
/** Persisted approval discovery for one agent. */
const AGENT_SUSPENDED_RUNS = /^\/agents\/[^/]+\/suspended-runs$/i;
/** Official AI SDK UI stream route, including `resumeData` continuations. */
const AGENT_CHAT = /^\/chat\/[^/]+$/i;
/** Durable run observation for one agent-owned chat stream. */
const AGENT_CHAT_RUN = /^\/chat\/[^/]+\/runs\/[^/]+$/i;
/** Explicit cancellation for one durable chat run. */
const AGENT_CHAT_RUN_ABORT = /^\/chat\/[^/]+\/runs\/[^/]+\/abort$/i;
/** Native resource-scoped memory reads used by history and the thread list. */
const MEMORY_READ = /^\/memory\/threads(?:\/[^/]+(?:\/messages)?)?$/i;
/** Native thread rename/delete routes. */
const MEMORY_THREAD_MUTATION = /^\/memory\/threads\/[^/]+$/i;

/**
 * Whether a request to the stock `@mastra/express` sub-app should be
 * dispatched, given the configured {@link MastraApiGateOptions.access}.
 *
 * `path` is mount-relative (what the plugin's catch-all sees, e.g.
 * `/chat/x`, `/memory/threads`, `/mcp`). In `"scoped"`
 * mode the allowlist is deliberately tight - the chat client only ever
 * needs agent inference, read-only agent metadata, resource-scoped memory,
 * this plugin's own `/route/*` routes, and (when enabled) MCP. The remaining
 * admin, mutating, and bulk-export surface stays denied by default.
 */
export function isMastraRequestAllowed(
  method: string,
  path: string,
  opts: MastraApiGateOptions,
): boolean {
  if (opts.access === "full") return true;
  const p = path.startsWith("/") ? path : `/${path}`;
  // The plugin's `/route/*` additions validate their own inputs and trusted
  // AppKit request context before reaching product behavior.
  if (p === "/route" || p.startsWith("/route/")) return true;
  if (opts.mcpPath && p === opts.mcpPath) return true;
  const m = method.toUpperCase();
  const nativeMcp = p.match(/^\/mcp\/([^/]+)\/mcp$/);
  if (m === "POST" && nativeMcp && opts.mcpServerIds?.has(decodeURIComponent(nativeMcp[1]!))) {
    return true;
  }
  if (m === "POST" && AGENT_CHAT.test(p)) return true;
  if ((m === "GET" || m === "HEAD") && AGENT_CHAT_RUN.test(p)) return true;
  if (m === "POST" && AGENT_CHAT_RUN_ABORT.test(p)) return true;
  if (m === "POST" && AGENT_INFERENCE.test(p)) return true;
  if (m === "GET" && (AGENT_METADATA.test(p) || AGENT_SUSPENDED_RUNS.test(p))) return true;
  if (m === "GET" && MEMORY_READ.test(p)) return true;
  if ((m === "PATCH" || m === "DELETE") && MEMORY_THREAD_MUTATION.test(p)) return true;
  if (m === "POST" && p === "/memory/messages/delete") return true;
  return false;
}

/**
 * Keep Mastra custom API routes mount-relative when the Express subapp is
 * hosted under AppKit's `/api/<plugin>` path.
 */
export function attachRoutePatchMiddleware(app: express.Express): void {
  app.use((req, _res, next) => {
    const isCustomRoute =
      req.path === "/chat" ||
      req.path.startsWith("/chat/") ||
      req.path === "/route" ||
      req.path.startsWith("/route/");
    if (!isCustomRoute) return next();
    req.originalUrl = req.url;
    next();
  });
}

/**
 * Finish a chat request when Mastra throws because the workflow is no
 * longer suspended. Duplicate approve/resume and late `consumeStream`
 * both hit that path; the client already has (or will reload) the
 * completed turn.
 */
export function attachStaleResumeRecovery(app: express.Express): void {
  app.use(
    (error: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
      if (!isStaleMastraResumeError(error)) {
        next(error);
        return;
      }
      logger.warn("ignored stale mastra resume", {
        path: req.path,
        error: toError(error),
      });
      if (res.headersSent) {
        res.end();
        return;
      }
      res.status(200);
      openEventStream(res);
      writeEvent(res, { data: { type: "start" } });
      writeEvent(res, { data: { type: "finish" } });
      writeEvent(res, { data: "[DONE]", raw: true });
      res.end();
    },
  );
}
