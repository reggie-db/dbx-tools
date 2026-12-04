/**
 * One authentication client per profile.
 *
 * `@dbx-tools/auth` gives each client its own credential store and token
 * lifecycle, so sharing one client per profile is what keeps concurrent
 * requests on a single token acquisition.
 *
 * @module
 */

import { log, toError } from "@dbx-tools/shared-core";
import { type AuthClient, createAuthClient } from "../client.ts";
import type { DatabricksAuthOptions } from "../config.ts";
import type { WorkspaceFetchClient } from "./workspace.ts";

const logger = log.logger("auth:fetch:credentials");

/** Creates an authentication client, injectable for tests. */
export type AuthClientFactory = (options: DatabricksAuthOptions) => Promise<AuthClient>;

/**
 * Per-profile client cache. Any `fetchWorkspace` client works, so a host that
 * already owns its credentials (such as an AppKit workspace client) can supply
 * them directly.
 */
export interface CredentialPool {
  /** Return the shared client for a profile, creating it once. */
  client(profile: string): Promise<WorkspaceFetchClient>;
}

/** Options for {@link createCredentialPool}. */
export interface CredentialPoolOptions {
  /** Databricks configuration file passed to every client. */
  readonly configFile?: string | undefined;
  /** Client factory. Defaults to `createAuthClient`. */
  readonly create?: AuthClientFactory;
}

/** Create a single-flight, per-profile authentication client cache. */
export function createCredentialPool(options: CredentialPoolOptions = {}): CredentialPool {
  const create = options.create ?? ((authOptions) => createAuthClient(authOptions));
  const clients = new Map<string, Promise<AuthClient>>();
  return {
    client(profile) {
      const existing = clients.get(profile);
      if (existing) return existing;
      logger.debug("creating Databricks auth client", {
        profile,
        ...(options.configFile ? { configFile: options.configFile } : {}),
      });
      const created = create({
        profile,
        ...(options.configFile ? { configFile: options.configFile } : {}),
      });
      clients.set(profile, created);
      created.then(
        (client) =>
          logger.debug("created Databricks auth client", {
            profile,
            authType: "authType" in client ? client.authType : undefined,
          }),
        (error: unknown) => {
          clients.delete(profile);
          logger.debug("Databricks auth client creation failed", {
            profile,
            error: toError(error),
          });
        },
      );
      return created;
    },
  };
}
