/**
 * Send a decided request upstream and shape the response for the client.
 *
 * Credentialed requests go through `@dbx-tools/databricks` `fetchWorkspace`,
 * which owns minting, the header policy, and the single 401 refresh. This
 * module adds only proxy concerns: hop-by-hop headers, redirect rewriting,
 * and decoded-body header cleanup.
 *
 * @module
 */

import { log } from "@dbx-tools/shared-core";

import type { CredentialPool } from "./credentials.ts";
import type { CredentialedDecision, UncredentialedDecision } from "./decide.ts";
import type { HostOverride } from "./options.ts";
import { classifyUpstream } from "./upstream.ts";
import { fetchWorkspace, type WorkspaceFetchOptions } from "./workspace.ts";

const logger = log.logger("auth:fetch:forward");

/** Request headers that describe one hop and never travel upstream. */
const HOP_BY_HOP_REQUEST = [
  "connection",
  "content-length",
  "host",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "proxy-connection",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
];

/**
 * Response headers dropped before the client sees them. `fetch` decodes the
 * body, so the upstream encoding and length no longer describe it.
 */
const HOP_BY_HOP_RESPONSE = [
  "connection",
  "content-encoding",
  "content-length",
  "keep-alive",
  "transfer-encoding",
];

/** A decision that sends the request upstream. */
export type ForwardDecision = CredentialedDecision | UncredentialedDecision;

/** Runtime collaborators for forwarding. */
export interface ForwardContext extends Pick<WorkspaceFetchOptions, "fetcher"> {
  readonly credentials: CredentialPool;
  readonly login: boolean;
  readonly hosts: readonly HostOverride[];
}

/** Remove hop-by-hop request headers, returning a copy. */
export function upstreamRequestHeaders(headers: RequestInit["headers"]): Headers {
  const result = new Headers(headers);
  for (const name of HOP_BY_HOP_REQUEST) result.delete(name);
  return result;
}

/**
 * Send one request for a forward decision with `redirect: "manual"`, so the
 * caller decides how redirects reach the client.
 */
export async function forwardRequest(
  decision: ForwardDecision,
  init: RequestInit,
  context: ForwardContext,
): Promise<Response> {
  const fetcher = context.fetcher ?? globalThis.fetch.bind(globalThis);
  const headers = upstreamRequestHeaders(init.headers);
  const request: RequestInit = { ...init, headers, redirect: "manual" };
  const target = `${decision.target.origin}${decision.target.pathname}`;
  if (!decision.credentialed) {
    for (const name of decision.strip) headers.delete(name);
    const response = await fetcher(decision.target, request);
    logger.debug("forwarded request without credentials", {
      method: init.method ?? "GET",
      target,
      status: response.status,
    });
    return response;
  }
  const callerCredential =
    headers.has("authorization") && !decision.strip.includes("authorization");
  const app = decision.upstream.address?.kind === "app";
  const client = await context.credentials.client(decision.profile);
  const response = await fetchWorkspace(client, decision.target, request, {
    headerPolicy: decision.policy,
    strip: decision.strip,
    login: context.login,
    ...(app
      ? {
          isRejected: (candidate: Response) =>
            candidate.status === 401 || isSignInRedirect(candidate),
        }
      : {}),
    fetcher: async (input, sent) => {
      logger.debug("sending credentialed request", {
        method: sent?.method ?? "GET",
        target,
        profile: decision.profile,
        credential: callerCredential && decision.policy === "preserve" ? "caller" : "profile",
        headers: [...new Headers(sent?.headers).keys()],
      });
      return fetcher(input, sent);
    },
    ...(decision.headers ? { headers: decision.headers } : {}),
  });
  logger.debug("received upstream response", {
    target,
    profile: decision.profile,
    status: response.status,
  });
  if (app && isSignInRedirect(response)) {
    await response.body?.cancel();
    logger.debug("app redirected to sign-in; credential rejected", {
      target,
      profile: decision.profile,
      credential: callerCredential && decision.policy === "preserve" ? "caller" : "profile",
    });
    return signInRejected(decision, callerCredential && decision.policy === "preserve");
  }
  return response;
}

/**
 * Whether an app answered with its browser sign-in redirect, which it does when
 * the request carried no credential it accepts.
 */
export function isSignInRedirect(response: Response): boolean {
  if (response.status < 300 || response.status >= 400) return false;
  const location = response.headers.get("location");
  if (!location) return false;
  try {
    return new URL(location, "https://app.invalid").pathname.startsWith("/oidc/");
  } catch {
    return false;
  }
}

function signInRejected(decision: CredentialedDecision, callerCredential: boolean): Response {
  const credential = callerCredential
    ? "the caller's authorization header"
    : `profile ${decision.profile}`;
  return Response.json(
    {
      error: {
        code: "app_credential_rejected",
        message: `${decision.target.origin} redirected to browser sign-in, so it did not accept ${credential}. Databricks Apps accept OAuth tokens (U2M or M2M) from a principal with CAN USE on the app.`,
        upstream: decision.target.origin,
        profile: decision.profile,
      },
    },
    { status: 403, headers: { "x-auth-proxy-error": "app_credential_rejected" } },
  );
}

/**
 * Compute the exact headers a credentialed request would carry, without
 * sending it. WebSocket upgrades use this so they follow the same policy as
 * HTTP requests.
 */
export async function credentialedHeaders(
  decision: CredentialedDecision,
  inbound: RequestInit["headers"],
  context: ForwardContext,
): Promise<Headers> {
  let captured = new Headers();
  await forwardRequest(
    decision,
    { method: "GET", headers: inbound },
    {
      ...context,
      fetcher: async (_input, init) => {
        captured = new Headers(init?.headers);
        return new Response(null, { status: 204 });
      },
    },
  );
  return captured;
}

/** Copy an upstream response for the client, rewriting `Location` and decoded-body headers. */
export function clientResponse(
  upstream: Response,
  decision: ForwardDecision,
  hosts: readonly HostOverride[],
): Response {
  const headers = new Headers(upstream.headers);
  for (const name of HOP_BY_HOP_RESPONSE) headers.delete(name);
  const location = headers.get("location");
  if (location) {
    const rewritten = rewriteLocation(location, decision, hosts);
    logger.debug("rewrote redirect location", {
      status: upstream.status,
      from: location.split("?")[0],
      to: rewritten.split("?")[0],
      changed: rewritten !== location,
    });
    headers.set("location", rewritten);
  }
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers,
  });
}

/**
 * Map an upstream redirect onto the proxy.
 *
 * In path-host mode a same-origin target becomes `/<host>/...` and a target on
 * another recognized Databricks host becomes `/<thatHost>/...`. In every other
 * mode a same-origin target becomes a proxy-relative path. Foreign targets,
 * such as an identity provider, are returned unchanged.
 */
export function rewriteLocation(
  location: string,
  decision: ForwardDecision,
  hosts: readonly HostOverride[],
): string {
  let target: URL;
  try {
    target = new URL(location, decision.target);
  } catch {
    return location;
  }
  const rest = `${target.pathname}${target.search}${target.hash}`;
  const pathHost = decision.credentialed && decision.mode === "path-host";
  if (target.origin === decision.target.origin) {
    return pathHost ? `${decision.pathPrefix ?? ""}${rest}` : rest;
  }
  if (pathHost && target.protocol === "https:" && classifyUpstream(target, hosts)?.credentialed) {
    return `/${target.host}${rest}`;
  }
  return location;
}
