/**
 * The routing and credential decision for one inbound request.
 *
 * The fetch, handler, and server surfaces all call {@link decide}, so a given
 * request gets the same target, profile, and header plan from each.
 *
 * @module
 */

import { log, toError } from "@dbx-tools/shared-core";

import type { HeaderPolicy, ResolvedDatabricksFetchOptions, Route } from "./options.ts";
import {
  classifyUpstream,
  matchProfile,
  ProfileMatchError,
  type ProfileSource,
  type Upstream,
} from "./upstream.ts";

const logger = log.logger("auth:fetch:decide");
const LOCALHOST_SUFFIX = ".localhost";

/** How a request was routed. */
export type RouteMode = "route" | "static" | "subdomain" | "path-host" | "fallback";

/** Forward with credentials minted for `profile`. */
export interface CredentialedDecision {
  readonly action: "forward";
  readonly credentialed: true;
  readonly mode: RouteMode;
  readonly target: URL;
  readonly upstream: Upstream;
  readonly profile: string;
  readonly policy: HeaderPolicy;
  readonly strip: readonly string[];
  readonly headers?: Readonly<Record<string, string>>;
  /** Path prefix the client used, for path-host redirect rewriting. */
  readonly pathPrefix?: string;
}

/** Forward without credentials. */
export interface UncredentialedDecision {
  readonly action: "forward";
  readonly credentialed: false;
  readonly mode: RouteMode;
  readonly target: URL;
  readonly strip: readonly string[];
}

/** Answer locally without contacting an upstream. */
export interface RejectDecision {
  readonly action: "reject";
  readonly status: number;
  readonly reason: string;
}

/** The outcome of {@link decide}: forward with or without credentials, or reject. */
export type Decision = CredentialedDecision | UncredentialedDecision | RejectDecision;

/** Inputs shared by every decision. */
export interface DecideContext {
  readonly options: ResolvedDatabricksFetchOptions;
  readonly profiles: ProfileSource;
}

/**
 * Decide where an inbound request goes.
 *
 * `url` is the inbound URL as the client addressed the proxy, including its
 * Host. Route rules run first, then the static upstream, then subdomain and
 * path-host routing. A request no rule claims is rejected with 404.
 */
export function decide(url: URL, context: DecideContext): Decision {
  const decision = route(url, context);
  logDecision(`${url.host}${url.pathname}`, decision);
  return decision;
}

function route(url: URL, context: DecideContext): Decision {
  const { options } = context;
  const host = url.hostname.toLowerCase();
  for (const [index, route] of options.routes.entries()) {
    const prefix = matchRoute(route, url, host);
    if (prefix === undefined) continue;
    logger.debug("auth-proxy route matched", { index, prefix: prefix || "*" });
    const path = route.stripPrefix ? stripPath(url.pathname, prefix) : url.pathname;
    if (route.fallback) {
      return {
        action: "forward",
        credentialed: false,
        mode: "fallback",
        target: join(route.fallback, path, url.search),
        strip: route.strip ?? options.strip,
      };
    }
    return credentialed(join(route.upstream!, path, url.search), "route", context, route, true);
  }
  if (options.upstream) {
    return credentialed(
      join(options.upstream, url.pathname, url.search),
      "static",
      context,
      undefined,
      true,
    );
  }
  if (options.subdomain && host.endsWith(LOCALHOST_SUFFIX)) {
    const upstreamHost = host.slice(0, -LOCALHOST_SUFFIX.length);
    return credentialed(
      join(`https://${upstreamHost}`, url.pathname, url.search),
      "subdomain",
      context,
    );
  }
  if (options.pathHost) {
    const [, first = "", ...rest] = url.pathname.split("/");
    const segment = decodeSegment(first).toLowerCase();
    if (segment && isUpstreamHost(segment, context)) {
      return credentialed(
        join(`https://${segment}`, `/${rest.join("/")}`, url.search),
        "path-host",
        context,
        undefined,
        false,
        `/${segment}`,
      );
    }
  }
  return { action: "reject", status: 404, reason: "No auth-proxy route matches this request." };
}

/**
 * Decide a request addressed directly to its upstream, as a library fetch
 * call does. The static upstream and route upstreams count as declared.
 */
export function decideTarget(target: URL, context: DecideContext): Decision {
  const decision = routeTarget(target, context);
  logDecision(target.origin, decision);
  return decision;
}

function routeTarget(target: URL, context: DecideContext): Decision {
  const { options } = context;
  const route = options.routes.find(
    (candidate) => candidate.upstream && new URL(candidate.upstream).origin === target.origin,
  );
  const declared =
    route !== undefined ||
    (options.upstream !== undefined && new URL(options.upstream).origin === target.origin);
  return credentialed(target, route ? "route" : "static", context, route, declared);
}

/** Whether a bare hostname would be accepted as a credentialed upstream. */
export function isUpstreamHost(host: string, context: Pick<DecideContext, "options">): boolean {
  if (!host.includes(".")) return false;
  return classifyUpstream(`https://${host}`, context.options.hosts)?.credentialed === true;
}

function credentialed(
  target: URL,
  mode: RouteMode,
  context: DecideContext,
  route?: Route,
  declared = false,
  pathPrefix?: string,
): Decision {
  const { options } = context;
  const upstream = classifyUpstream(target, options.hosts);
  if (!upstream || (!upstream.credentialed && !declared)) {
    return {
      action: "reject",
      status: 404,
      reason: `${target.host} is not a Databricks host or a declared upstream.`,
    };
  }
  let profile: string;
  try {
    profile = matchProfile(upstream, {
      staticProfile: route?.profile ?? options.profile,
      fallbackProfile: options.fallbackProfile,
      preferAuthType: options.preferAuthType,
      profiles: context.profiles(),
    });
  } catch (error) {
    if (error instanceof ProfileMatchError) {
      logger.warn("auth-proxy profile match failed", { error: toError(error) });
      return { action: "reject", status: 502, reason: error.message };
    }
    throw error;
  }
  return {
    action: "forward",
    credentialed: true,
    mode,
    target,
    upstream,
    profile,
    policy: route?.policy ?? options.policy,
    strip: route?.strip ?? options.strip,
    ...(route?.headers ? { headers: route.headers } : {}),
    ...(pathPrefix ? { pathPrefix } : {}),
  };
}

function logDecision(request: string, decision: Decision): void {
  if (decision.action === "reject") {
    logger.debug("auth-proxy rejected request", {
      request,
      status: decision.status,
      reason: decision.reason,
    });
    return;
  }
  logger.debug("auth-proxy routed request", {
    request,
    mode: decision.mode,
    target: `${decision.target.origin}${decision.target.pathname}`,
    credentialed: decision.credentialed,
    ...(decision.credentialed
      ? {
          profile: decision.profile,
          policy: decision.policy,
          extraHeaders: Object.keys(decision.headers ?? {}),
        }
      : {}),
    strip: decision.strip,
  });
}

function matchRoute(route: Route, url: URL, host: string): string | undefined {
  if (route.match.host && route.match.host.toLowerCase() !== host) return undefined;
  const prefixes = route.match.pathPrefix;
  if (!prefixes) return "";
  return prefixes.find((prefix) => pathMatches(url.pathname, prefix));
}

function pathMatches(pathname: string, prefix: string): boolean {
  if (prefix.endsWith("/")) return pathname.startsWith(prefix) || pathname === prefix.slice(0, -1);
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

function stripPath(pathname: string, prefix: string): string {
  const trimmed = prefix.endsWith("/") ? prefix.slice(0, -1) : prefix;
  const rest = pathname.slice(trimmed.length);
  return rest.startsWith("/") ? rest : `/${rest}`;
}

function join(origin: string, pathname: string, search: string): URL {
  const base = new URL(origin);
  const basePath = base.pathname.replace(/\/+$/, "");
  base.pathname = `${basePath}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
  base.search = search;
  return base;
}

function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}
