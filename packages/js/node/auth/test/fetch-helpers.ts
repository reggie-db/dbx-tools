import type { DatabricksProfileSummary } from "@dbx-tools/shared-auth";
import type { AuthClient, TokenOptions } from "../src/client.ts";

import type { CredentialPool } from "../src/fetch/credentials.ts";
import type { DatabricksFetchDependencies } from "../src/fetch/runtime.ts";

export const AWS_WORKSPACE = "https://dbc-1a2b3c4d-5e6f.cloud.databricks.com";
export const AZURE_WORKSPACE = "https://adb-2548836972759138.18.azuredatabricks.net";
export const AITR_APP = "https://ai-transformation-queue-7474644928866155.aws.databricksapps.com";

export const PROFILES: DatabricksProfileSummary[] = [
  {
    name: "aws",
    host: AWS_WORKSPACE,
    target: "workspace",
    authType: "databricks-cli",
    principal: "user@example.com",
  },
  {
    name: "azure",
    host: AZURE_WORKSPACE,
    target: "workspace",
    authType: "databricks-cli",
    principal: "user@example.com",
  },
  {
    name: "FEVM-AI-TRANSFORMATION",
    host: "https://fevm.cloud.databricks.com",
    workspaceId: "7474644928866155",
    target: "workspace",
    authType: "databricks-cli",
    principal: "user@example.com",
  },
] as DatabricksProfileSummary[];

/** A recorded upstream call. */
export interface Seen {
  readonly url: string;
  readonly method: string;
  readonly headers: Headers;
  readonly body?: string;
}

/** Credential pool whose clients mint `Bearer <profile>-<n>` and count acquisitions. */
export function fakeCredentials(): CredentialPool & { readonly minted: string[] } {
  const minted: string[] = [];
  const clients = new Map<string, AuthClient>();
  return {
    minted,
    async client(profile) {
      let client = clients.get(profile);
      if (!client) {
        let count = 0;
        client = {
          host: "",
          profile,
          principal: "user@example.com",
          target: "workspace",
          authType: "databricks-cli",
          token: async () => ({ accessToken: "x", tokenType: "Bearer", scopes: [] }),
          headers: async (options?: TokenOptions) => {
            count += options?.refresh ? 10 : 1;
            minted.push(profile);
            return { authorization: `Bearer ${profile}-${count}` };
          },
          logout: async () => undefined,
        } as unknown as AuthClient;
        clients.set(profile, client);
      }
      return client;
    },
  };
}

/** Recording fetch that answers with `respond`, or 200 "ok". */
export function recordingFetch(
  respond: (request: Seen, index: number) => Response | Promise<Response> = () =>
    new Response("ok"),
): { fetcher: typeof globalThis.fetch; seen: Seen[] } {
  const seen: Seen[] = [];
  const fetcher = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = input instanceof Request ? input.url : input.toString();
    const body =
      typeof init.body === "string"
        ? init.body
        : init.body instanceof ReadableStream
          ? await new Response(init.body).text()
          : undefined;
    const record: Seen = {
      url,
      method: init.method ?? "GET",
      headers: new Headers(init.headers),
      ...(body !== undefined ? { body } : {}),
    };
    seen.push(record);
    return respond(record, seen.length - 1);
  }) as typeof globalThis.fetch;
  return { fetcher, seen };
}

/** Standard test dependencies. */
export function dependencies(
  fetcher: typeof globalThis.fetch,
  credentials: CredentialPool = fakeCredentials(),
): DatabricksFetchDependencies {
  return { fetcher, credentials, profiles: () => PROFILES };
}
