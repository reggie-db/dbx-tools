/**
 * Construct an auth-backed Databricks SDK client and resolve workspace
 * identity from it. Server-only.
 *
 * @module
 */

import {
  WorkspaceClient,
  type Config,
  type CredentialProvider,
} from "@databricks/sdk-experimental";
import { type AuthClient, type DatabricksAuthOptions, createAuthClient } from "@dbx-tools/auth";
import {
  boundedRetryDelay,
  databricksDomain,
  log,
  memoize,
  parseDatabricksAddress,
  sleep,
  toError,
  type UrlBuilder,
  urlBuilder,
} from "@dbx-tools/shared-core";
import { z } from "zod";

const logger = log.logger("databricks/workspace-client");

const AccountWorkspaceSchema = z
  .object({
    workspace_name: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Human-readable workspace name returned by the Databricks Accounts API."),
  })
  .passthrough()
  .describe("Databricks account workspace metadata.");

/** Host and credential behavior for an externally authenticated workspace. */
export interface WorkspaceAuthentication {
  /** Resolve the workspace host. */
  getHost(): string | URL | Promise<string | URL>;
  /** Add the current workspace authentication headers. */
  authenticate(headers: Headers): void | Promise<void>;
  /** Refresh rejected credentials. Returns false when refresh is unavailable. */
  refresh?(): boolean | void | Promise<boolean | void>;
}

/** Options for {@link waitForWorkspaceAuth}. */
export interface WaitForWorkspaceAuthOptions {
  /** Stops waiting and rejects with the signal's reason. */
  readonly signal?: AbortSignal;
  /** Delay schedule between attempts; the last entry repeats. */
  readonly delaysMs?: readonly number[];
}

/** Best-effort workspace-name lookup controls. */
export interface TryGetWorkspaceNameOptions {
  /** Resolved authentication client. When omitted, the configured profile is resolved. */
  readonly auth?: AuthClient;
  /** Databricks CLI profile to resolve when {@link auth} is omitted. */
  readonly profile?: string;
  /** Request implementation, primarily for deterministic tests. */
  readonly fetch?: typeof globalThis.fetch;
  /** Stops account metadata lookup. */
  readonly signal?: AbortSignal;
}

export { WorkspaceClient };

const workspaceAuthentication = new WeakMap<WorkspaceClient, WorkspaceAuthentication>();

/** Create a legacy SDK client backed by the dbx-tools authentication lifecycle. */
export async function createWorkspaceClient(
  options: DatabricksAuthOptions = {},
): Promise<WorkspaceClient> {
  const auth = await createAuthClient(options);
  return createWorkspaceClientFromAuthentication({
    getHost: () => auth.host,
    async authenticate(headers) {
      for (const [name, value] of Object.entries(await auth.headers())) {
        headers.set(name, value);
      }
    },
    async refresh() {
      await auth.headers({ login: false, refresh: true });
    },
  });
}

/** Create a legacy SDK client from another owner's public auth surface. */
export async function createWorkspaceClientFromAuthentication(
  authentication: WorkspaceAuthentication,
): Promise<WorkspaceClient> {
  const credentials: CredentialProvider = {
    name: "pat",
    async configure(_config: Config) {
      return async (headers) => authentication.authenticate(headers);
    },
  };
  const client = new WorkspaceClient({
    host: String(await authentication.getHost()),
    credentials,
  });
  workspaceAuthentication.set(client, authentication);
  return client;
}

/** Refresh credentials attached by a dbx-tools workspace-client constructor. */
export async function refreshWorkspaceClientAuthentication(
  client: WorkspaceClient,
): Promise<boolean> {
  const authentication = workspaceAuthentication.get(client);
  if (!authentication?.refresh) return false;
  return (await authentication.refresh()) !== false;
}

const getDefaultWorkspaceClient = memoize(createWorkspaceClient);

/** Resolve a memoized default client from environment or profile authentication. */
export async function getWorkspaceClient(): Promise<WorkspaceClient> {
  return getDefaultWorkspaceClient();
}

async function getWorkspaceConfig(): Promise<Config | undefined> {
  try {
    return (await getWorkspaceClient()).config;
  } catch {
    return undefined;
  }
}

/** Current Databricks username for workspace home paths. */
export async function getCurrentUserName(client?: WorkspaceClient): Promise<string> {
  const resolved = client ?? (await getWorkspaceClient());
  const me = await resolved.currentUser.me();
  const userName = me.userName?.trim();
  if (!userName) throw new Error("Databricks currentUser.me() did not return a userName");
  return userName;
}

/** Call `currentUser.me()` until it succeeds, waiting between failures. */
export async function waitForWorkspaceAuth(
  client: WorkspaceClient,
  options: WaitForWorkspaceAuthOptions = {},
): Promise<Awaited<ReturnType<WorkspaceClient["currentUser"]["me"]>>> {
  for (let attempt = 0; ; attempt += 1) {
    options.signal?.throwIfAborted();
    try {
      return await client.currentUser.me();
    } catch (error) {
      const delayMs = boundedRetryDelay(attempt, options.delaysMs);
      logger.warn("workspace auth not ready", {
        attempt: attempt + 1,
        delayMs,
        error: toError(error),
      });
      await sleep(delayMs, options.signal);
    }
  }
}

/** Resolve the current workspace host. */
export async function getWorkspaceUrl(): Promise<UrlBuilder | undefined> {
  const config = await getWorkspaceConfig();
  if (config) {
    const configHost = urlBuilder(await config.getHost());
    if (configHost) return configHost;
  }
  return urlBuilder(process.env.DATABRICKS_HOST);
}

/** Resolve the current numeric workspace id when available. */
export async function getWorkspaceId(workspaceHost?: string): Promise<string | undefined> {
  const workspaceId = (await getWorkspaceConfig())?.workspaceId;
  if (workspaceId) return workspaceId;
  workspaceHost = workspaceHost ?? (await getWorkspaceUrl())?.host;
  if (!workspaceHost) return undefined;
  const address = parseDatabricksAddress(workspaceHost);
  return address?.kind === "workspace" || address?.kind === "app" ? address.workspaceId : undefined;
}

/**
 * Resolve the current workspace's human-readable name through the Accounts API.
 *
 * Account access, account id, and workspace id are not available to every
 * workspace user or profile. This lookup is intentionally best-effort and
 * returns `undefined` for missing metadata, authentication failures,
 * permission failures, invalid payloads, or aborted requests.
 */
export async function tryGetWorkspaceName(
  options: TryGetWorkspaceNameOptions = {},
): Promise<string | undefined> {
  try {
    const auth =
      options.auth ??
      (await createAuthClient(options.profile?.trim() ? { profile: options.profile.trim() } : {}));
    const accountId = auth.accountId?.trim();
    const workspaceId = auth.workspaceId?.trim() || (await getWorkspaceId(auth.host));
    const accountOrigin = accountOriginForHost(auth.host);
    if (!accountId || !workspaceId || !accountOrigin) return undefined;

    const response = await (options.fetch ?? globalThis.fetch)(
      `${accountOrigin}/api/2.0/accounts/${encodeURIComponent(accountId)}/workspaces/${encodeURIComponent(workspaceId)}`,
      {
        headers: await auth.headers({ login: false, signal: options.signal }),
        signal: options.signal,
      },
    );
    if (!response.ok) return undefined;
    const parsed = AccountWorkspaceSchema.safeParse(await response.json());
    return parsed.success ? parsed.data.workspace_name : undefined;
  } catch {
    return undefined;
  }
}

function accountOriginForHost(host: string): string | undefined {
  const address = parseDatabricksAddress(host);
  if (!address) return undefined;
  if (address.kind === "account") return address.origin;
  if (!address.cloud) return undefined;
  const tier = address.tier === "prod" ? "" : `.${address.tier}`;
  return `https://accounts${tier}.${databricksDomain(address.cloud)}`;
}
