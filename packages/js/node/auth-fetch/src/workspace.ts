/**
 * Authenticated fetch for Databricks workspace HTTP APIs.
 *
 * @module
 */

import { type AuthClient, DEFAULT_ACCESS_TOKEN_HEADER, WORKSPACE_ID_HEADER } from "@dbx-tools/auth";

/**
 * The part of a Databricks SDK `WorkspaceClient` that {@link fetchWorkspace}
 * uses: its config resolves the host and applies credentials. Declared here so
 * `@dbx-tools/auth` does not depend on the SDK.
 */
export interface WorkspaceConfigClient {
  readonly config: {
    getHost(): string | URL | Promise<string | URL>;
    authenticate(headers: Headers): void | Promise<void>;
  };
}

/** Public host and authentication surface used by AppKit's modular client. */
export interface WorkspaceHttpClient {
  getHost(): string | URL | Promise<string | URL>;
  authenticate(headers: Headers): void | Promise<void>;
}

/** Authentication sources supported by {@link fetchWorkspace}. */
export type WorkspaceFetchClient = WorkspaceConfigClient | WorkspaceHttpClient | AuthClient;

/** How {@link fetchWorkspace} treats credentials the caller already set. */
export const WORKSPACE_HEADER_POLICIES = ["replace", "preserve"] as const;

/**
 * `replace` always overwrites `authorization` and the workspace-id header.
 * `preserve` keeps a caller-supplied `authorization` and adds the workspace id
 * only when it is absent.
 */
export type WorkspaceHeaderPolicy = (typeof WORKSPACE_HEADER_POLICIES)[number];

/** Options for {@link fetchWorkspace}. */
export interface WorkspaceFetchOptions {
  /** Credential handling for caller-supplied headers. Defaults to `replace`. */
  readonly headerPolicy?: WorkspaceHeaderPolicy;
  /** Request header names removed before credentials are applied. */
  readonly strip?: readonly string[];
  /** Extra headers applied under the same policy as the credential. */
  readonly headers?: Readonly<Record<string, string>>;
  /** Fetch implementation. Defaults to the global `fetch`. */
  readonly fetcher?: (
    ...arguments_: Parameters<typeof globalThis.fetch>
  ) => ReturnType<typeof globalThis.fetch>;
  /** Permit interactive login when an `AuthClient` has no usable token. Defaults to the client's own behavior. */
  readonly login?: boolean;
  /**
   * Whether a response means the applied credential was rejected and is worth
   * one refresh. Defaults to HTTP 401.
   */
  readonly isRejected?: (response: Response) => boolean;
}

/**
 * Execute one authenticated workspace request and refresh a rejected
 * credential once.
 *
 * Relative inputs are resolved against the client's workspace host. The 401
 * retry runs only when this call applied the credential and the body can be
 * replayed; a `ReadableStream` body is sent once.
 *
 * `init.signal` also bounds credential acquisition: an aborted request stops
 * waiting for a token renewal that another request holds.
 */
export async function fetchWorkspace(
  client: WorkspaceFetchClient,
  input: string | URL,
  init: RequestInit = {},
  options: WorkspaceFetchOptions = {},
): Promise<Response> {
  const fetcher = options.fetcher ?? globalThis.fetch.bind(globalThis);
  const policy = options.headerPolicy ?? "replace";
  const url = await workspaceUrl(client, input);
  const headers = new Headers(init.headers);
  for (const name of options.strip ?? []) headers.delete(name);
  const callerCredential = policy === "preserve" && headers.has(DEFAULT_ACCESS_TOKEN_HEADER);
  const callerWorkspaceId = policy === "preserve" ? headers.get(WORKSPACE_ID_HEADER) : null;
  const apply = async (refresh: boolean): Promise<boolean> => {
    if (callerCredential) {
      applyExtraHeaders(headers, options.headers, policy);
      return !refresh;
    }
    const applied = await untilAborted(
      authenticate(client, headers, refresh, options.login, init.signal ?? undefined),
      init.signal ?? undefined,
    );
    if (callerWorkspaceId !== null) headers.set(WORKSPACE_ID_HEADER, callerWorkspaceId);
    applyExtraHeaders(headers, options.headers, policy);
    return applied;
  };
  await apply(false);
  let response = await fetcher(url, { ...init, headers });
  if (
    !(options.isRejected ?? isUnauthorized)(response) ||
    callerCredential ||
    !isReplayable(init.body) ||
    !(await apply(true))
  ) {
    return response;
  }
  await response.body?.cancel();
  response = await fetcher(url, { ...init, headers });
  return response;
}

function applyExtraHeaders(
  headers: Headers,
  extra: Readonly<Record<string, string>> | undefined,
  policy: WorkspaceHeaderPolicy,
): void {
  for (const [name, value] of Object.entries(extra ?? {})) {
    if (policy === "replace" || !headers.has(name)) headers.set(name, value);
  }
}

function isUnauthorized(response: Response): boolean {
  return response.status === 401;
}

function isReplayable(body: RequestInit["body"]): boolean {
  return !(typeof ReadableStream !== "undefined" && body instanceof ReadableStream);
}

async function workspaceUrl(client: WorkspaceFetchClient, input: string | URL): Promise<URL> {
  if (input instanceof URL) return new URL(input);
  try {
    return new URL(input);
  } catch {
    return new URL(input, await workspaceHost(client));
  }
}

async function workspaceHost(client: WorkspaceFetchClient): Promise<string> {
  if (isWorkspaceClient(client)) return String(await client.config.getHost());
  if (isWorkspaceHttpClient(client)) return String(await client.getHost());
  return client.host;
}

/**
 * Settle with `operation`, or reject with the abort reason as soon as `signal`
 * aborts. SDK `authenticate(headers)` hooks take no signal, so this is what
 * lets an aborted request leave a credential wait it cannot cancel directly.
 */
function untilAborted<T>(operation: Promise<T>, signal: AbortSignal | undefined): Promise<T> {
  if (!signal) return operation;
  if (signal.aborted) {
    void operation.catch(() => undefined);
    return Promise.reject(signal.reason);
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      void operation.catch(() => undefined);
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
    operation.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(error);
      },
    );
  });
}

async function authenticate(
  client: WorkspaceFetchClient,
  headers: Headers,
  refresh: boolean,
  login: boolean | undefined,
  signal: AbortSignal | undefined,
): Promise<boolean> {
  headers.delete(DEFAULT_ACCESS_TOKEN_HEADER);
  headers.delete(WORKSPACE_ID_HEADER);
  if (isWorkspaceClient(client)) {
    if (refresh) return false;
    await client.config.authenticate(headers);
    return true;
  }
  if (isWorkspaceHttpClient(client)) {
    if (refresh) return false;
    await client.authenticate(headers);
    return true;
  }
  const tokenOptions = refresh
    ? { login: false, refresh: true }
    : login === undefined
      ? undefined
      : { login };
  const values = await client.headers(signal ? { ...tokenOptions, signal } : tokenOptions);
  for (const [name, value] of Object.entries(values)) headers.set(name, value);
  return true;
}

function isWorkspaceClient(client: WorkspaceFetchClient): client is WorkspaceConfigClient {
  return "config" in client;
}

function isWorkspaceHttpClient(client: WorkspaceFetchClient): client is WorkspaceHttpClient {
  return "getHost" in client && "authenticate" in client;
}
