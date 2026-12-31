import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { AuthClient, TokenOptions } from "@dbx-tools/auth";
import type { WorkspaceConfigClient } from "../src/workspace.ts";

import { fetchWorkspace, workspaceHeaders, workspaceHost } from "../src/workspace.ts";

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

describe("workspace client helpers", () => {
  it("resolves host and fresh headers for auth clients", async () => {
    const client = authClient(async (options) => ({
      authorization: options?.refresh ? "Bearer refreshed" : "Bearer current",
      "x-databricks-workspace-id": "42",
    }));
    assert.equal(await workspaceHost(client), "https://workspace.example.com/base/");
    const headers = await workspaceHeaders(client);
    assert.equal(headers.get("authorization"), "Bearer current");
    assert.equal(headers.get("x-databricks-workspace-id"), "42");
  });
});

describe("fetchWorkspace", () => {
  it("resolves relative paths and authenticates AuthClient requests", async () => {
    const seen: Array<{ input: URL; headers: Headers }> = [];
    const response = await fetchWorkspace(
      authClient(async () => ({ authorization: "Bearer fresh", "x-databricks-workspace-id": "1" })),
      "/api/2.0/test",
      { headers: { authorization: "Bearer stale", accept: "application/json" } },
      {
        fetcher: async (input, init) => {
          seen.push({ input: input as URL, headers: new Headers(init?.headers) });
          return new Response(null, { status: 200 });
        },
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
      {
        fetcher: async (_input, init) => {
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
      },
    );

    assert.equal(response.status, 204);
    assert.equal(cancelled, true);
    assert.deepEqual(authorizations, ["Bearer initial", "Bearer refreshed"]);
    assert.deepEqual(headerCalls, [undefined, { login: false, refresh: true }]);
  });

  it("releases the rejected response if credential refresh fails", async () => {
    const failure = new Error("refresh failed");
    let cancelled = false;
    const client = authClient(async (options) => {
      if (options?.refresh) throw failure;
      return { authorization: "Bearer initial" };
    });
    const body = new ReadableStream({
      cancel() {
        cancelled = true;
      },
    });
    await assert.rejects(
      fetchWorkspace(
        client,
        "/api/2.0/test",
        {},
        {
          fetcher: async () => new Response(body, { status: 401 }),
        },
      ),
      (error) => error === failure,
    );
    assert.equal(cancelled, true);
  });

  it("skips host lookup and authentication for an already cancelled request", async () => {
    const reason = new Error("cancelled");
    let called = false;
    const client: WorkspaceConfigClient = {
      config: {
        getHost() {
          called = true;
          return "https://workspace.example.com";
        },
        authenticate() {
          called = true;
        },
      },
    };
    await assert.rejects(
      fetchWorkspace(client, "/api/2.0/test", { signal: AbortSignal.abort(reason) }),
      (error) => error === reason,
    );
    assert.equal(called, false);
  });

  it("uses AppKit workspace authentication without retrying external clients", async () => {
    let fetchCalls = 0;
    const client = {
      config: {
        getHost: async () => new URL("https://workspace.example.com"),
        authenticate: async (headers: Headers) => headers.set("authorization", "Bearer appkit"),
      },
    } as unknown as WorkspaceConfigClient;

    const response = await fetchWorkspace(
      client,
      "/api/2.0/test",
      {},
      {
        fetcher: async (_input, init) => {
          fetchCalls += 1;
          assert.equal(new Headers(init?.headers).get("authorization"), "Bearer appkit");
          return new Response("rejected", { status: 401 });
        },
      },
    );

    assert.equal(response.status, 401);
    assert.equal(fetchCalls, 1);
  });

  it("stops waiting for workspace authentication when the request aborts", async () => {
    const controller = new AbortController();
    const reason = new Error("client disconnected");
    let authenticating!: () => void;
    const started = new Promise<void>((resolve) => {
      authenticating = resolve;
    });
    const client = {
      config: {
        getHost: async () => new URL("https://workspace.example.com"),
        authenticate: () => {
          authenticating();
          return new Promise<void>(() => undefined);
        },
      },
    } as unknown as WorkspaceConfigClient;

    const response = fetchWorkspace(
      client,
      "/api/2.0/test",
      { signal: controller.signal },
      {
        fetcher: async () => {
          throw new Error("must not send without credentials");
        },
      },
    );
    await started;
    controller.abort(reason);
    await assert.rejects(response, (error) => error === reason);
  });

  it("passes the request signal to an auth client", async () => {
    const controller = new AbortController();
    const seen: unknown[] = [];
    const client = authClient(async (options) => {
      seen.push(options);
      return { authorization: "Bearer initial" };
    });
    await fetchWorkspace(
      client,
      "/api/2.0/test",
      { signal: controller.signal },
      { login: false, fetcher: async () => new Response(null, { status: 204 }) },
    );
    assert.deepEqual(seen, [{ login: false, signal: controller.signal }]);
  });

  it("preserves caller credentials without minting or retrying", async () => {
    let minted = 0;
    let fetchCalls = 0;
    const client = authClient(async () => {
      minted += 1;
      return { authorization: "Bearer minted", "x-databricks-workspace-id": "1" };
    });
    const response = await fetchWorkspace(
      client,
      "/api/2.0/test",
      { headers: { authorization: "Bearer caller" } },
      {
        headerPolicy: "preserve",
        headers: { "x-extra": "added" },
        fetcher: async (_input, init) => {
          fetchCalls += 1;
          const headers = new Headers(init?.headers);
          assert.equal(headers.get("authorization"), "Bearer caller");
          assert.equal(headers.get("x-extra"), "added");
          return new Response(null, { status: 401 });
        },
      },
    );
    assert.equal(response.status, 401);
    assert.equal(minted, 0);
    assert.equal(fetchCalls, 1);
  });

  it("preserves a caller workspace id while injecting a missing credential", async () => {
    const response = await fetchWorkspace(
      authClient(async () => ({
        authorization: "Bearer minted",
        "x-databricks-workspace-id": "1",
      })),
      "/api/2.0/test",
      { headers: { "x-databricks-workspace-id": "2" } },
      {
        headerPolicy: "preserve",
        fetcher: async (_input, init) => {
          const headers = new Headers(init?.headers);
          assert.equal(headers.get("authorization"), "Bearer minted");
          assert.equal(headers.get("x-databricks-workspace-id"), "2");
          return new Response(null, { status: 200 });
        },
      },
    );
    assert.equal(response.status, 200);
  });

  it("strips named headers and replaces credentials by default", async () => {
    await fetchWorkspace(
      authClient(async () => ({ authorization: "Bearer minted" })),
      "/api/2.0/test",
      { headers: { authorization: "Bearer caller", cookie: "a=b", "x-forwarded-email": "x" } },
      {
        strip: ["cookie", "x-forwarded-email"],
        fetcher: async (_input, init) => {
          const headers = new Headers(init?.headers);
          assert.equal(headers.get("authorization"), "Bearer minted");
          assert.equal(headers.has("cookie"), false);
          assert.equal(headers.has("x-forwarded-email"), false);
          return new Response(null, { status: 200 });
        },
      },
    );
  });

  it("does not replay a streamed body after a rejected credential", async () => {
    let fetchCalls = 0;
    const response = await fetchWorkspace(
      authClient(async () => ({ authorization: "Bearer minted" })),
      "/api/2.0/upload",
      { method: "POST", body: new ReadableStream(), duplex: "half" } as RequestInit,
      {
        fetcher: async () => {
          fetchCalls += 1;
          return new Response(null, { status: 401 });
        },
      },
    );
    assert.equal(response.status, 401);
    assert.equal(fetchCalls, 1);
  });

  it("refreshes once when a custom rejection check matches", async () => {
    const authorizations: Array<string | null> = [];
    const response = await fetchWorkspace(
      authClient(async (options) => ({
        authorization: options?.refresh ? "Bearer refreshed" : "Bearer initial",
      })),
      "/app",
      {},
      {
        isRejected: (candidate) => candidate.status === 302,
        fetcher: async (_input, init) => {
          authorizations.push(new Headers(init?.headers).get("authorization"));
          return authorizations.length === 1
            ? new Response(null, { status: 302, headers: { location: "/oidc/authorize" } })
            : new Response("ok");
        },
      },
    );
    assert.equal(response.status, 200);
    assert.deepEqual(authorizations, ["Bearer initial", "Bearer refreshed"]);
  });
});
