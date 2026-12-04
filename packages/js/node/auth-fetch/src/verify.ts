/**
 * Startup verification for statically configured upstreams.
 *
 * Each static upstream is called once with its profile's credential, so a
 * wrong profile or a missing app permission fails at startup instead of on
 * the first client request.
 *
 * @module
 */

import { log, workspaceObjectUrl } from "@dbx-tools/shared-core";

import { decideTarget } from "./decide.ts";
import { forwardRequest } from "./forward.ts";
import type { DatabricksFetchOptions } from "./options.ts";
import {
  type DatabricksFetchDependencies,
  type DatabricksFetchRuntime,
  createDatabricksFetchRuntime,
} from "./runtime.ts";

const logger = log.logger("auth:fetch:verify");
const WORKSPACE_IDENTITY_PATH = "/api/2.0/preview/scim/v2/Me";

/** Outcome of verifying one static upstream. */
export interface VerificationResult {
  /** Upstream origin. */
  readonly upstream: string;
  /** Profile whose credential was tried, when one matched. */
  readonly profile?: string;
  /** HTTP status returned by the upstream, or 0 when no request was sent. */
  readonly status: number;
  /** Whether the upstream accepted the credential. */
  readonly ok: boolean;
  /** Authenticated identity, when the upstream reports one. */
  readonly identity?: string;
  /** Workspace overview link for an app upstream, where its permissions are managed. */
  readonly appLink?: string;
  /** Explanation for a failure. */
  readonly message?: string;
}

/** Error raised when at least one static upstream rejects its credential. */
export class UpstreamVerificationError extends Error {
  constructor(readonly results: readonly VerificationResult[]) {
    super(
      results
        .filter((result) => !result.ok)
        .map(
          (result) =>
            `${result.upstream} (profile ${result.profile ?? "none"}): ${result.message ?? `HTTP ${result.status}`}`,
        )
        .join("\n"),
    );
    this.name = "UpstreamVerificationError";
  }
}

/** Verify every static upstream and throw when any rejects its credential. */
export async function verifyUpstreams(
  options: DatabricksFetchOptions | DatabricksFetchRuntime = {},
  dependencies: DatabricksFetchDependencies = {},
): Promise<readonly VerificationResult[]> {
  const runtime = createDatabricksFetchRuntime(options, dependencies);
  const targets = staticTargets(runtime);
  const results = await Promise.all(targets.map((target) => verifyOne(runtime, target)));
  for (const result of results) logger.debug("verified upstream", { ...result });
  if (results.some((result) => !result.ok)) throw new UpstreamVerificationError(results);
  return results;
}

interface StaticTarget {
  readonly upstream: string;
  readonly verifyPath?: string | undefined;
}

function staticTargets(runtime: DatabricksFetchRuntime): StaticTarget[] {
  const { options } = runtime;
  const targets: StaticTarget[] = options.upstream ? [{ upstream: options.upstream }] : [];
  for (const route of options.routes) {
    if (route.upstream) targets.push({ upstream: route.upstream, verifyPath: route.verifyPath });
  }
  const seen = new Set<string>();
  return targets.filter((target) => {
    const key = `${target.upstream}|${target.verifyPath ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

async function verifyOne(
  runtime: DatabricksFetchRuntime,
  target: StaticTarget,
): Promise<VerificationResult> {
  const origin = new URL(target.upstream).origin;
  const probe = decideTarget(new URL(origin), runtime.decide);
  if (probe.action === "reject" || !probe.credentialed) {
    return {
      upstream: origin,
      status: 0,
      ok: false,
      message: probe.action === "reject" ? probe.reason : "Upstream does not accept credentials.",
    };
  }
  const address = probe.upstream.address;
  const path = target.verifyPath ?? (address?.kind === "app" ? "/" : WORKSPACE_IDENTITY_PATH);
  const decision = decideTarget(new URL(path, origin), runtime.decide);
  if (decision.action === "reject" || !decision.credentialed) {
    return { upstream: origin, profile: probe.profile, status: 0, ok: false };
  }
  const appLink =
    address?.kind === "app" && address.appName && address.workspaceId
      ? appOverviewLink(runtime, address.appName, address.workspaceId)
      : undefined;
  const response = await forwardRequest(
    decision,
    { method: "GET", headers: { accept: "application/json" } },
    runtime.forward,
  );
  const ok = response.status < 400;
  const identity = ok && path === WORKSPACE_IDENTITY_PATH ? await userName(response) : undefined;
  if (identity === undefined) await response.body?.cancel();
  return {
    upstream: origin,
    profile: decision.profile,
    status: response.status,
    ok,
    ...(identity ? { identity } : {}),
    ...(appLink ? { appLink } : {}),
    ...(ok ? {} : { message: failureMessage(response.status, address?.kind === "app") }),
  };
}

function appOverviewLink(
  runtime: DatabricksFetchRuntime,
  appName: string,
  workspaceId: string,
): string | undefined {
  const profile = runtime.decide
    .profiles()
    .find((candidate) => candidate.workspaceId === workspaceId);
  return profile?.host ? workspaceObjectUrl(profile.host, { kind: "app", id: appName }) : undefined;
}

async function userName(response: Response): Promise<string | undefined> {
  try {
    const body = (await response.json()) as { userName?: unknown };
    return typeof body.userName === "string" ? body.userName : undefined;
  } catch {
    return undefined;
  }
}

function failureMessage(status: number, app: boolean): string {
  if (app && (status === 401 || status === 403)) {
    return `HTTP ${status}. Databricks Apps accept OAuth tokens (U2M or M2M) with access to the app; check the profile's auth type and the app permissions.`;
  }
  return `HTTP ${status}.`;
}
