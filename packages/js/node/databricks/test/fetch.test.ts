import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { WorkspaceClient } from "@databricks/appkit";
import type { AuthClient, TokenOptions } from "@dbx-tools/auth";

import { fetchWorkspace } from "../src/fetch/workspace.ts";

function authClient(
  headers: (options?: TokenOptions) => Promise<Record<string, string>>,
): AuthClient {
  return {
    host: "https://workspace.example.com/base/",
    principal: "user@example.com",
    target: "workspace",
    authType: "pat",
    token: async () => ({ accessToken: "token", tokenType: "Bearer", scopes: [] }),
    headers,
    logout: async () => undefined,
  } as unknown as AuthClient;
}

describe("fetchWorkspace", () => {
  it("resolves relative paths and authenticates AuthClient requests", async () => {
    const seen: Array<{ input: URL; headers: Headers }> = [];
    const response = await fetchWorkspace(
      authClient(async () => ({ authorization: "Bearer fresh", "x-databricks-workspace-id": "1" })),
      "/api/2.0/test",
      { headers: { authorization: "Bearer stale", accept: "application/json" } },
      async (input, init) => {
        seen.push({ input: input as URL, headers: new Headers(init?.headers) });
        return new Response(null, { status: 200 });
      },
    );

    assert.equal(response.status, 200);
    assert.equal(seen[0]?.input.toString(), "https://workspace.example.com/api/2.0/test");
    assert.equal(seen[0]?.headers.get("authorization"), "Bearer fresh");
    assert.equal(seen[0]?.headers.get("x-databricks-workspace-id"), "1");
    assert.equal(seen[0]?.headers.get("accept"), "application/json");
  });

  it("refreshes once, cancels the rejected body, and replays the request", async () => {
    const headerCalls: Array<TokenOptions | undefined> = [];
    const authorizations: Array<string | null> = [];
    let cancelled = false;
    let fetchCalls = 0;
    const client = authClient(async (options) => {
      headerCalls.push(options);
      return { authorization: options?.refresh ? "Bearer refreshed" : "Bearer initial" };
    });

    const response = await fetchWorkspace(
      client,
      "/api/2.0/test",
      { method: "POST", body: "replayable" },
      async (_input, init) => {
        fetchCalls += 1;
        authorizations.push(new Headers(init?.headers).get("authorization"));
        if (fetchCalls === 1) {
          return new Response(
            new ReadableStream({
              cancel() {
                cancelled = true;
              },
            }),
            { status: 401 },
          );
        }
        return new Response(null, { status: 204 });
      },
    );

    assert.equal(response.status, 204);
    assert.equal(cancelled, true);
    assert.deepEqual(authorizations, ["Bearer initial", "Bearer refreshed"]);
    assert.deepEqual(headerCalls, [undefined, { login: false, refresh: true }]);
  });

  it("uses AppKit workspace authentication without retrying external clients", async () => {
    let fetchCalls = 0;
    const client = {
      config: {
        getHost: async () => new URL("https://workspace.example.com"),
        authenticate: async (headers: Headers) => headers.set("authorization", "Bearer appkit"),
      },
    } as unknown as WorkspaceClient;

    const response = await fetchWorkspace(client, "/api/2.0/test", {}, async (_input, init) => {
      fetchCalls += 1;
      assert.equal(new Headers(init?.headers).get("authorization"), "Bearer appkit");
      return new Response("rejected", { status: 401 });
    });

    assert.equal(response.status, 401);
    assert.equal(fetchCalls, 1);
  });
});
