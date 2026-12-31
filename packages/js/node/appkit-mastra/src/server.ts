/**
 * Express-layer helpers for request context, route patching, and the scoped
 * native API gate. The required `@mastra/express` adapter is loaded separately.
 *
 * @module
 */

import { getExecutionContext } from "@databricks/appkit";
import {
  type CallerUser,
  credentialExpiry,
  executionContextAuth,
  MASTRA_AUTH_MODE_KEY,
  MASTRA_USER_KEY,
  openEventStream,
  writeEvent,
} from "@dbx-tools/appkit";
import { id, log, toError } from "@dbx-tools/shared-core";
import { isStaleMastraResumeError } from "@dbx-tools/shared-mastra";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import type express from "express";

import {
  AGENT_CHAT,
  AGENT_CHAT_RUN,
  AGENT_CHAT_RUN_ABORT,
  AGENT_INFERENCE,
  AGENT_METADATA,
  AGENT_SUSPENDED_RUNS,
  MEMORY_READ,
  MEMORY_THREAD_MUTATION,
} from "./_server-routes.ts";
import {
  attributedUserId,
  DATABRICKS_OAUTH_SCOPES_KEY,
  MASTRA_REQUEST_ID_KEY,
  MASTRA_USER_EMAIL_KEY,
  MASTRA_USER_NAME_KEY,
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
  MASTRA_MODEL_OVERRIDE_KEY,
  MASTRA_AI_DECIDE_REASONING_EFFORT_KEY,
  MASTRA_AI_DECIDE_SESSION_KEY,
  MASTRA_AI_DECIDE_UPGRADE_KEY,
  MASTRA_MODEL_ROUTE_KEY,
  MASTRA_RESOLVED_MODEL_KEY,
  MASTRA_MODEL_ROUTING_INPUT_KEY,
} from "./serving.ts";
import { MASTRA_MLFLOW_TRACE_ID_KEY } from "./trace-message.ts";

const logger = log.logger("mastra/server");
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
  MASTRA_MODEL_ROUTING_INPUT_KEY,
  MASTRA_MODEL_ROUTE_KEY,
  MASTRA_AI_DECIDE_REASONING_EFFORT_KEY,
  MASTRA_AI_DECIDE_SESSION_KEY,
  MASTRA_AI_DECIDE_UPGRADE_KEY,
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
 * A resumed run still gets the resuming request's user: every HTTP request
 * starts with a new context whose trusted keys are cleared first, and Mastra
 * drops the original user when it merges the suspended run's context.
 */
export async function stampRequestContextUser(
  requestContext: RequestContext,
  attributed: AttributedIdentity = {},
): Promise<void> {
  if ([MASTRA_USER_KEY, MASTRA_RESOURCE_ID_KEY].every((key) => requestContext.get(key))) return;
  requestContext.set(MASTRA_APPLICATION_USER_KEY, attributed.userId ?? attributed.email ?? null);
  const executionContext = getExecutionContext();
  void initializeRequestMlflowTraceInfo(executionContext.client);
  const auth = executionContextAuth(executionContext);
  const expiry = await credentialExpiry(executionContext);
  // The Databricks CREDENTIAL is always the ambient execution context's client
  // (OBO in a user context, the service principal otherwise). WHO the turn is
  // attributed to can differ: in `service-principal` mode every request shares
  // the SP client, but the forwarded user id must still key the memory thread
  // and the per-user cache namespace so two callers don't share a conversation.
  const user: CallerUser = {
    id: attributedUserId(executionContext, attributed.userId),
    executionContext,
    ...(expiry ? { expiry } : {}),
  };
  requestContext.set(MASTRA_USER_KEY, user);
  requestContext.set(MASTRA_RESOURCE_ID_KEY, user.id);
  requestContext.set(MASTRA_AUTH_MODE_KEY, auth);
  // AppKit's `UserContext` surfaces display name / email only on
  // OBO requests. Service-context calls (background tasks, server
  // start-up) leave these undefined and we skip the stamp so
  // downstream trace metadata stays absent rather than empty. In
  // `service-principal` mode the forwarded email still identifies the caller,
  // so it is used for trace metadata even though the client is the SP.
  let userName: string | undefined;
  let email: string | undefined = attributed.email;
  if ("isUserContext" in executionContext) {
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
