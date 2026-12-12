/**
 * Shared runtime wiring for every auth-proxy surface.
 *
 * @module
 */

import { log } from "@dbx-tools/shared-core";

import { createCredentialPool, type CredentialPool } from "./credentials.ts";
import type { DecideContext } from "./decide.ts";
import type { ForwardContext } from "./forward.ts";
import {
  type DatabricksFetchOptions,
  resolveDatabricksFetchOptions,
  type ResolvedDatabricksFetchOptions,
} from "./options.ts";
import { profileSource, type ProfileSource } from "./upstream.ts";

const logger = log.logger("auth:fetch:runtime");

/** Injectable collaborators for the fetch, handler, and server surfaces. */
export interface DatabricksFetchDependencies {
  /** Per-profile credential cache. */
  readonly credentials?: CredentialPool;
  /** Configured profiles. Defaults to the Databricks config file through `@dbx-tools/auth`. */
  readonly profiles?: ProfileSource;
  /** Upstream fetch implementation. */
  readonly fetcher?: ForwardContext["fetcher"];
}

/** Resolved options plus the decision and forwarding contexts built from them. */
export interface DatabricksFetchRuntime {
  readonly options: ResolvedDatabricksFetchOptions;
  readonly decide: DecideContext;
  readonly forward: ForwardContext;
}

/** Resolve options once and build the contexts every surface shares. */
export function createDatabricksFetchRuntime(
  options: DatabricksFetchOptions | DatabricksFetchRuntime = {},
  dependencies: DatabricksFetchDependencies = {},
): DatabricksFetchRuntime {
  if (isDatabricksFetchRuntime(options)) return options;
  const resolved = resolveDatabricksFetchOptions(options);
  logger.debug("resolved auth-proxy options", {
    listen: resolved.listen,
    profile: resolved.profile,
    fallbackProfile: resolved.fallbackProfile,
    preferAuthType: resolved.preferAuthType,
    upstream: resolved.upstream,
    routes: resolved.routes.map((route) => ({
      match: route.match,
      target: route.upstream ?? route.fallback,
      credentialed: route.upstream !== undefined,
      profile: route.profile,
    })),
    hosts: resolved.hosts.map(({ host, kind, profile }) => ({ host, kind, profile })),
    pathHost: resolved.pathHost,
    subdomain: resolved.subdomain,
    policy: resolved.policy,
    strip: resolved.strip,
    allowLoopback: resolved.allowLoopback,
    bearerToken: resolved.bearerToken ? "set" : "unset",
    login: resolved.login,
  });
  return {
    options: resolved,
    decide: {
      options: resolved,
      profiles: dependencies.profiles ?? profileSource(resolved.configFile),
    },
    forward: {
      credentials:
        dependencies.credentials ?? createCredentialPool({ configFile: resolved.configFile }),
      login: resolved.login,
      hosts: resolved.hosts,
      ...(dependencies.fetcher ? { fetcher: dependencies.fetcher } : {}),
    },
  };
}

/** Whether a value is an already-built runtime. */
export function isDatabricksFetchRuntime(
  value: DatabricksFetchOptions | DatabricksFetchRuntime,
): value is DatabricksFetchRuntime {
  return "decide" in value && "forward" in value;
}
