/**
 * Upstream classification and deterministic profile matching.
 *
 * Classification is the shared Databricks address parser plus the operator's
 * declared host overrides. Only classified or declared upstreams may receive
 * credentials; everything else is external.
 *
 * @module
 */

import { type DatabricksAuthOptions, listProfiles, selectPreferredProfile } from "@dbx-tools/auth";
import type { DatabricksProfileSummary } from "@dbx-tools/shared-auth";
import {
  type DatabricksAddress,
  log,
  parseDatabricksAddress,
  toError,
  type UrlLike,
  urlBuilder,
} from "@dbx-tools/shared-core";

import type { HostOverride } from "./options.ts";

const logger = log.logger("auth:fetch:upstream");

/** A request target after classification. */
export interface Upstream {
  /** Target origin, such as `https://adb-1.2.azuredatabricks.net`. */
  readonly origin: string;
  /** Lowercase target hostname. */
  readonly host: string;
  /** Whether credentials may be sent to this upstream. */
  readonly credentialed: boolean;
  /** Parsed Databricks address, when the host follows a Databricks pattern. */
  readonly address?: DatabricksAddress;
  /** Workspace id from the address or a host override. */
  readonly workspaceId?: string;
  /** Profile pinned by a host override. */
  readonly profile?: string;
}

/** Profile list source, injectable for tests. */
export type ProfileSource = () => readonly DatabricksProfileSummary[];

/** Inputs for {@link matchProfile}. */
export interface ProfileMatchInput {
  /** Static profile that wins over every other rule. */
  readonly staticProfile?: string | undefined;
  /** Profile pinned by the route that matched the request. */
  readonly ruleProfile?: string | undefined;
  /** Profile used when no other rule selects one, and to break a tie it belongs to. */
  readonly fallbackProfile?: string | undefined;
  /** Configured profiles, without secrets. */
  readonly profiles: readonly DatabricksProfileSummary[];
  /** Auth-owned preference applied only to ambient same-target candidates. */
  readonly preferAuthType?: DatabricksAuthOptions["preferAuthType"];
}

/** Why an upstream could not be bound to exactly one profile. */
export class ProfileMatchError extends Error {
  constructor(
    readonly reason: "unmatched" | "ambiguous",
    readonly upstream: string,
    readonly candidates: readonly string[],
  ) {
    super(
      reason === "ambiguous"
        ? `More than one Databricks profile matches ${upstream}: ${candidates.join(", ")}. Set a profile for this upstream.`
        : `No Databricks profile matches ${upstream}. Add a profile for this host or set one explicitly.`,
    );
    this.name = "ProfileMatchError";
  }
}

/** Classify a target URL or host against built-in patterns and overrides. */
export function classifyUpstream(
  input: UrlLike,
  hosts: readonly HostOverride[] = [],
): Upstream | undefined {
  const upstream = classify(input, hosts);
  logger.debug("classified upstream", {
    input: String(input instanceof URL ? input.origin : input),
    ...(upstream
      ? {
          origin: upstream.origin,
          credentialed: upstream.credentialed,
          source: upstream.address
            ? "address"
            : upstream.credentialed
              ? "host-override"
              : "external",
          kind: upstream.address?.kind,
          workspaceId: upstream.workspaceId,
          profile: upstream.profile,
        }
      : { credentialed: false, source: "invalid" }),
  });
  return upstream;
}

function classify(input: UrlLike, hosts: readonly HostOverride[]): Upstream | undefined {
  const url = urlBuilder(input);
  if (!url) return undefined;
  const host = url.hostname.toLowerCase();
  const override = hosts.find((entry) => entry.host === host);
  if (override) {
    if (url.protocol !== "https:") return undefined;
    return {
      origin: url.origin,
      host,
      credentialed: true,
      ...(override.workspaceId ? { workspaceId: override.workspaceId } : {}),
      ...(override.profile ? { profile: override.profile } : {}),
    };
  }
  const address = parseDatabricksAddress(url);
  if (!address) return { origin: url.origin, host, credentialed: false };
  const workspaceId = address.kind === "account" ? undefined : address.workspaceId;
  return {
    origin: address.origin,
    host,
    credentialed: true,
    address,
    ...(workspaceId ? { workspaceId } : {}),
  };
}

/** Default profile source backed by `@dbx-tools/auth`. */
export function profileSource(configFile?: string): ProfileSource {
  return () => listProfiles(configFile ? { configFile } : {});
}

/**
 * Select exactly one profile for an upstream: static profile, then route or
 * host-override profile, then exact origin, then workspace id, then the
 * fallback profile. Ambient ties use the auth owner's preference order;
 * unresolved ties and misses throw {@link ProfileMatchError}.
 */
export function matchProfile(upstream: Upstream, input: ProfileMatchInput): string {
  try {
    const { profile, rule } = selectProfile(upstream, input);
    logger.debug("selected Databricks profile", { upstream: upstream.origin, profile, rule });
    return profile;
  } catch (error) {
    logger.debug("no Databricks profile selected", {
      upstream: upstream.origin,
      configured: input.profiles.map(({ name }) => name),
      error: toError(error),
    });
    throw error;
  }
}

/** The profile chosen for an upstream and the rule that chose it. */
interface ProfileSelection {
  readonly profile: string;
  readonly rule:
    | "static"
    | "route"
    | "host-override"
    | "origin"
    | "workspace-id"
    | "fallback"
    | "fallback-tie-break"
    | "preferred-auth-type";
}

function selectProfile(upstream: Upstream, input: ProfileMatchInput): ProfileSelection {
  if (input.staticProfile) return { profile: input.staticProfile, rule: "static" };
  if (input.ruleProfile) return { profile: input.ruleProfile, rule: "route" };
  if (upstream.profile) return { profile: upstream.profile, rule: "host-override" };
  const byOrigin = input.profiles.filter((profile) => profileOrigin(profile) === upstream.origin);
  if (byOrigin.length === 1) return { profile: byOrigin[0]!.name, rule: "origin" };
  if (byOrigin.length > 1) return breakTie(upstream, byOrigin, input);
  const workspaceId = upstream.workspaceId;
  if (workspaceId) {
    const byWorkspace = input.profiles.filter(
      (profile) => profileWorkspaceId(profile) === workspaceId,
    );
    if (byWorkspace.length === 1) return { profile: byWorkspace[0]!.name, rule: "workspace-id" };
    if (byWorkspace.length > 1) return breakTie(upstream, byWorkspace, input);
  }
  if (input.fallbackProfile) return { profile: input.fallbackProfile, rule: "fallback" };
  throw new ProfileMatchError("unmatched", upstream.origin, []);
}

function breakTie(
  upstream: Upstream,
  candidates: readonly DatabricksProfileSummary[],
  input: ProfileMatchInput,
): ProfileSelection {
  const names = candidates.map(({ name }) => name);
  if (input.fallbackProfile && names.includes(input.fallbackProfile)) {
    return { profile: input.fallbackProfile, rule: "fallback-tie-break" };
  }
  // An auth-type preference cannot select an account or workspace identity.
  const sameTarget = (["target", "accountId", "workspaceId"] as const).every(
    (field) => new Set(candidates.map((profile) => profile[field]).filter(Boolean)).size <= 1,
  );
  if (sameTarget) {
    const preferred = selectPreferredProfile(candidates, undefined, input);
    if (preferred) return { profile: preferred.name, rule: "preferred-auth-type" };
  }
  throw new ProfileMatchError("ambiguous", upstream.origin, names);
}

function profileOrigin(profile: DatabricksProfileSummary): string | undefined {
  return profile.host ? urlBuilder(profile.host)?.origin : undefined;
}

function profileWorkspaceId(profile: DatabricksProfileSummary): string | undefined {
  if (profile.workspaceId) return profile.workspaceId;
  const address = profile.host ? parseDatabricksAddress(profile.host) : undefined;
  return address?.kind === "workspace" ? address.workspaceId : undefined;
}
