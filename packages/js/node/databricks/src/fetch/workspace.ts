/**
 * Authenticated fetch for Databricks workspace HTTP APIs.
 *
 * @module
 */

import type { WorkspaceClient } from "@databricks/appkit";
import {
  DEFAULT_ACCESS_TOKEN_HEADER,
  type AuthClient,
  WORKSPACE_ID_HEADER,
} from "@dbx-tools/auth";

/** Authentication sources supported by {@link fetchWorkspace}. */
export type WorkspaceFetchClient = WorkspaceClient | AuthClient;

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
  return isWorkspaceClient(client)
    ? (await client.config.getHost()).toString()
    : client.host;
}

async function authenticate(
  client: WorkspaceFetchClient,
  headers: Headers,
  refresh: boolean,
): Promise<boolean> {
  headers.delete(DEFAULT_ACCESS_TOKEN_HEADER);
  headers.delete(WORKSPACE_ID_HEADER);
  if (isWorkspaceClient(client)) {
    if (refresh && !(await refreshWorkspaceClient(client))) return false;
    await client.config.authenticate(headers);
    return true;
  }
  const values = await client.headers(refresh ? { login: false, refresh: true } : undefined);
  for (const [name, value] of Object.entries(values)) headers.set(name, value);
  return true;
}

function isWorkspaceClient(client: WorkspaceFetchClient): client is WorkspaceClient {
  return "config" in client;
}

async function refreshWorkspaceClient(client: WorkspaceClient): Promise<boolean> {
  const appkitModule: string = "@dbx-tools/appkit";
  const { refreshWorkspaceClientAuthentication } = await import(appkitModule);
  return refreshWorkspaceClientAuthentication(client);
}
