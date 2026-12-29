/** Optional Express adapter for the AppKit-Mastra server. */

import {
  type CallerUser,
  executionContextAuth,
  MASTRA_USER_KEY,
  requestUserEmail,
  requestUserId,
} from "@dbx-tools/appkit";
import {
  getAccessTokenScopes,
  id,
  isRecord,
  log,
  parseCookies,
  sequence,
  type Logger,
  toIdentifierWithOptions,
  trimToNull,
} from "@dbx-tools/shared-core";
import {
  MLFLOW_TRACE_ID_HEADER,
  THREAD_ID_HEADER,
  THREAD_ID_QUERY,
} from "@dbx-tools/shared-mastra";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { MastraServer as ExpressMastraServer } from "@mastra/express";
import { trace } from "@opentelemetry/api";
import type express from "express";

import { AGENT_CHAT, AGENT_INFERENCE, WORKFLOW_STREAM } from "./_server-routes.ts";
import {
  activeChatTracingOptions,
  recordActiveTraceAuth,
  recordActiveTraceUser,
} from "./_telemetry.ts";
import { workflowRunAccess } from "./chat.ts";
import {
  DATABRICKS_OAUTH_SCOPES_KEY,
  MASTRA_REQUEST_ID_KEY,
  MASTRA_USER_EMAIL_KEY,
  MASTRA_USER_NAME_KEY,
  type MastraPluginConfig,
} from "./config.ts";
import { MASTRA_ORIGIN_KEY } from "./request-context.ts";
import { clearTrustedRequestContext, requestOrigin, stampRequestContextUser } from "./server.ts";
import {
  extractAiDecideObjective,
  extractModelOverride,
  MASTRA_AI_DECIDE_OBJECTIVE_KEY,
  MASTRA_MODEL_OVERRIDE_KEY,
  MASTRA_SMART_ROUTER_INPUT_KEY,
  resolveServingConfig,
} from "./serving.ts";
import { MASTRA_MLFLOW_TRACE_ID_KEY, stripUntrustedTraceParts } from "./trace-message.ts";

const INVALID_TRACE_ID = "0".repeat(32);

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
      if (!(await this.workflowRunAllowed(req, requestContext))) {
        res.status(404).json({ error: "Run not found or no longer available" });
        return;
      }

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

  /** Refuse a workflow stream request that names another user's run. */
  private async workflowRunAllowed(
    req: express.Request,
    requestContext: RequestContext,
  ): Promise<boolean> {
    const workflowId = WORKFLOW_STREAM.exec(req.path)?.[1];
    const runId = isRecord(req.body) ? req.body.runId : undefined;
    if (!workflowId || typeof runId !== "string" || !runId) return true;
    return workflowRunAccess(
      this.mastra,
      decodeURIComponent(workflowId),
      runId,
      requestContext.get(MASTRA_RESOURCE_ID_KEY),
    );
  }

  async configureRequestContextUser(req: express.Request, requestContext: RequestContext) {
    // Pass the forwarded caller identity so `service-principal` mode still keys
    // memory / cache / traces per user even though the client is the app SP.
    // In an OBO context these are ignored in favor of the context's own user.
    await stampRequestContextUser(requestContext, {
      userId: requestUserId(req),
      email: requestUserEmail(req),
    });
    const user = requestContext.get(MASTRA_USER_KEY) as CallerUser | undefined;
    if (user) {
      recordActiveTraceAuth(executionContextAuth(user.executionContext));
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
