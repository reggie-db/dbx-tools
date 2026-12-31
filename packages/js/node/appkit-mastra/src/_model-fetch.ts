/** Request credentials for model calls. */
import type { WorkspaceClient } from "@databricks/appkit";
import { fetchWorkspace } from "@dbx-tools/auth-fetch";
import type { DatabricksLanguageModelOptions } from "@dbx-tools/model-transport";

/**
 * Send each model call with the client's current token. A run can outlast the token it
 * started with, and the client renews the app's own token. Image models also download
 * attached files through this function, so other hosts never receive the token.
 */
export function modelFetch(
  client: WorkspaceClient,
  host: string | URL,
): NonNullable<DatabricksLanguageModelOptions["fetch"]> {
  const { origin } = new URL(host);
  return async (input, init) => {
    const request = new Request(input as string, init);
    if (new URL(request.url).origin !== origin) return globalThis.fetch(input as string, init);
    if (!(input instanceof Request)) return fetchWorkspace(client, input, init);
    return fetchWorkspace(client, request.url, {
      method: request.method,
      headers: request.headers,
      body: await request.arrayBuffer(),
      signal: request.signal,
    });
  };
}
