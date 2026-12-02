/**
 * Authenticated fetch for Databricks workspace HTTP APIs.
 *
 * @module
 */

import type { WorkspaceClient } from "@databricks/sdk-experimental";
import { DEFAULT_ACCESS_TOKEN_HEADER, type AuthClient, WORKSPACE_ID_HEADER } from "@dbx-tools/auth";

/** Public host and authentication surface used by AppKit's modular client. */
export interface WorkspaceHttpClient {
  getHost(): string | URL | Promise<string | URL>;
  authenticate(headers: Headers): void | Promise<void>;
}

/** Authentication sources supported by {@link fetchWorkspace}. */
export type WorkspaceFetchClient = WorkspaceClient | WorkspaceHttpClient | AuthClient;

/**
 * Execute one authenticated workspace request and refresh a rejected
 * credential once.
 *
 * Relative inputs are resolved against the client's workspace host. When a
 * request may be retried, its body must be replayable; do not pass a consumed
 * stream as `RequestInit.body`.
 */
export async function fetchWorkspace(
  client: WorkspaceFetchClient,
  input: string | URL,
  init: RequestInit = {},
  fetcher: typeof globalThis.fetch = globalThis.fetch.bind(globalThis),
): Promise<Response> {
  const url = await workspaceUrl(client, input);
  const headers = new Headers(init.headers);
  await authenticate(client, headers, false);
  let response = await fetcher(url, { ...init, headers });
  if (response.status !== 401 || !(await authenticate(client, headers, true))) {
    return response;
  }
  await response.body?.cancel();
  response = await fetcher(url, { ...init, headers });
  return response;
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
  if (isWorkspaceClient(client)) return (await client.config.getHost()).toString();
  if (isWorkspaceHttpClient(client)) return String(await client.getHost());
  return client.host;
}

async function authenticate(
  client: WorkspaceFetchClient,
  headers: Headers,
  refresh: boolean,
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
  const values = await client.headers(refresh ? { login: false, refresh: true } : undefined);
  for (const [name, value] of Object.entries(values)) headers.set(name, value);
  return true;
}

function isWorkspaceClient(client: WorkspaceFetchClient): client is WorkspaceClient {
  return "config" in client;
}

function isWorkspaceHttpClient(client: WorkspaceFetchClient): client is WorkspaceHttpClient {
  return "getHost" in client && "authenticate" in client;
}
