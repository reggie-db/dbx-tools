import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  createWorkspaceClient as createNativeWorkspaceClient,
  ServiceContext,
} from "@databricks/appkit";
import type { AuthClient } from "@dbx-tools/auth";
import { createWorkspaceClient } from "../src/workspace-client.ts";

const DATABRICKS_ENVIRONMENT_KEYS = [
  "DATABRICKS_CONFIG_FILE",
  "DATABRICKS_CONFIG_PROFILE",
  "DATABRICKS_HOST",
  "DATABRICKS_TOKEN",
  "DATABRICKS_WORKSPACE_ID",
] as const;

/** Process-wide key under which the module keeps its fetch wrapper. */
const WORKSPACE_FETCH_STATE = Symbol.for("@dbx-tools/appkit.workspace-fetch-context");

interface RecordedRequest {
  readonly request: Request;
}

describe("AppKit workspace authentication", () => {
  it("renews an expired service-principal token from inside a workspace call", async () => {
    const previousEnvironment = Object.fromEntries(
      DATABRICKS_ENVIRONMENT_KEYS.map((key) => [key, process.env[key]]),
    );
    const originalFetch = globalThis.fetch;
    const fetchState = globalThis as unknown as Record<symbol, unknown>;
    const previousFetchState = fetchState[WORKSPACE_FETCH_STATE];
    const origin = "https://renewal.example.com";
    const authorizations: (string | null)[] = [];
    let tokenRequests = 0;

    try {
      for (const key of DATABRICKS_ENVIRONMENT_KEYS) delete process.env[key];
      // Install the wrapper over this transport instead of one from another test.
      delete fetchState[WORKSPACE_FETCH_STATE];
      globalThis.fetch = new Proxy(originalFetch, {
        apply: async (_target, _receiver, [input, init]) => {
          const request = new Request(input instanceof URL ? input.href : input, init);
          const path = new URL(request.url).pathname;
          if (path === "/oidc/.well-known/oauth-authorization-server") {
            return Response.json({ token_endpoint: `${origin}/oidc/v1/token` });
          }
          if (path === "/oidc/v1/token") {
            tokenRequests += 1;
            assert.match(request.headers.get("authorization") ?? "", /^Basic /);
            return Response.json({
              access_token: `service-token-${tokenRequests}`,
              token_type: "Bearer",
              // The startup token is already inside the refresh buffer.
              expires_in: tokenRequests === 1 ? 1 : 3600,
            });
          }
          authorizations.push(request.headers.get("authorization"));
          return Response.json({ endpoints: [] });
        },
      });

      const client = await createWorkspaceClient({
        host: origin,
        clientId: "service-client",
        clientSecret: "service-secret",
      });
      await Promise.all([
        client.request({ method: "GET", path: "/api/2.0/first" }),
        client.modelServing.listInferenceEndpoints({}),
      ]);

      assert.deepEqual(authorizations, ["Bearer service-token-2", "Bearer service-token-2"]);
      assert.equal(tokenRequests, 2);
    } finally {
      globalThis.fetch = originalFetch;
      if (previousFetchState === undefined) delete fetchState[WORKSPACE_FETCH_STATE];
      else fetchState[WORKSPACE_FETCH_STATE] = previousFetchState;
      for (const key of DATABRICKS_ENVIRONMENT_KEYS) {
        const previous = previousEnvironment[key];
        if (previous === undefined) delete process.env[key];
        else process.env[key] = previous;
      }
    }
  });

  it("keeps every client and delayed SDK call in its own dynamic auth scope", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dbx-tools-appkit-workspace-auth-"));
    const configFile = join(directory, "databrickscfg");
    const previousEnvironment = Object.fromEntries(
      DATABRICKS_ENVIRONMENT_KEYS.map((key) => [key, process.env[key]]),
    );
    const originalFetch = globalThis.fetch;
    const requests: RecordedRequest[] = [];
    let existingHookCalls = 0;

    try {
      await writeFile(
        configFile,
        [
          "[EXPLICIT]",
          "host = https://profile.example.com",
          "workspace_id = 1234567890123456",
          "auth_type = pat",
          "token = profile-token",
          "",
          "[SECOND]",
          "host = https://second.example.com",
          "workspace_id = 2222222222222222",
          "auth_type = pat",
          "token = second-profile-token",
          "",
          "[AMBIENT]",
          "host = https://ambient.example.com",
          "workspace_id = 9999999999999999",
          "auth_type = pat",
          "token = ambient-token",
          "",
        ].join("\n"),
      );
      process.env.DATABRICKS_CONFIG_FILE = configFile;
      process.env.DATABRICKS_CONFIG_PROFILE = "AMBIENT";
      process.env.DATABRICKS_HOST = "https://ambient.example.com";
      process.env.DATABRICKS_TOKEN = "ambient-token";
      process.env.DATABRICKS_WORKSPACE_ID = "9999999999999999";
      const transportFetch = async (
        input: Parameters<typeof globalThis.fetch>[0],
        init?: Parameters<typeof globalThis.fetch>[1],
      ) => {
        await Promise.resolve();
        const request =
          input instanceof Request ? new Request(input, init) : new Request(input.toString(), init);
        requests.push({ request });
        const path = new URL(request.url).pathname;
        if (path === "/api/2.0/serving-endpoints") {
          return Response.json({ endpoints: [] });
        }
        if (path === "/api/2.2/jobs/runs/list") {
          return Response.json({ runs: [], has_more: false });
        }
        if (path === "/api/2.2/jobs/run-now") {
          return Response.json({ run_id: 1 });
        }
        if (path === "/api/2.2/jobs/runs/get") {
          return Response.json({
            run_id: 1,
            state: { life_cycle_state: "TERMINATED", result_state: "SUCCESS" },
          });
        }
        if (path === "/api/2.0/preview/scim/v2/Me") {
          return Response.json(
            { id: "service-user" },
            { headers: { "x-databricks-org-id": "1234567890123456" } },
          );
        }
        return new Response(null, { status: 204 });
      };
      globalThis.fetch = new Proxy(originalFetch, {
        apply: (_target, _receiver, [input, init]) => {
          existingHookCalls += 1;
          const request = new Request(input instanceof URL ? input.href : input, init);
          const headers = new Headers(request.headers);
          headers.set("x-existing-fetch-hook", "preserved");
          return transportFetch(new Request(request, { headers }));
        },
      });

      const client = await createWorkspaceClient({
        profile: "EXPLICIT",
        clientOptions: ServiceContext.getClientOptions(),
      });
      assert.equal(await client.getHost(), "https://profile.example.com");
      const installedFetch = globalThis.fetch;
      assert.equal(installedFetch.preconnect, originalFetch.preconnect);

      const rawResponse = await client.request({ method: "GET", path: "/api/2.0/raw" });
      await rawResponse.body?.cancel();
      await client.modelServing.listInferenceEndpoints({});
      for await (const _run of client.jobs.listRunsIter({})) break;

      const nativeClient = createNativeWorkspaceClient({
        host: "https://profile.example.com",
        profile: "EXPLICIT",
        token: "native-token",
      });
      const existingClient = createWorkspaceClient(nativeClient);
      assert.notEqual(existingClient, nativeClient);
      assert.equal(createWorkspaceClient(nativeClient), existingClient);
      assert.equal(createWorkspaceClient(existingClient), existingClient);
      assert.equal(globalThis.fetch, installedFetch);
      const nativeResponse = await existingClient.request({
        method: "GET",
        path: "/api/2.0/native",
        headers: new Headers({ "x-databricks-workspace-id": "incorrect" }),
      });
      await nativeResponse.body?.cancel();
      await existingClient.modelServing.listInferenceEndpoints({});

      const dbxFetch = globalThis.fetch;
      let laterHookCalls = 0;
      const laterFetch = new Proxy(dbxFetch, {
        apply: (_target, _receiver, [input, init]) => {
          laterHookCalls += 1;
          const request = new Request(input instanceof URL ? input.href : input, init);
          const headers = new Headers(request.headers);
          headers.set("x-later-fetch-hook", "preserved");
          return dbxFetch(new Request(request, { headers }));
        },
      });
      globalThis.fetch = laterFetch;
      assert.equal(createWorkspaceClient(existingClient), existingClient);
      assert.equal(globalThis.fetch, laterFetch);

      let firstHeaderCalls = 0;
      let secondHeaderCalls = 0;
      const firstAuth = authClient(
        "https://profile.example.com",
        "1234567890123456",
        () => `first-token-${++firstHeaderCalls}`,
      );
      const secondAuth = authClient(
        "https://second.example.com",
        "2222222222222222",
        () => `second-token-${++secondHeaderCalls}`,
      );
      const [firstClient, secondClient] = await Promise.all([
        createWorkspaceClient(firstAuth),
        createWorkspaceClient(secondAuth),
      ]);
      await Promise.all([
        firstClient.request({ method: "GET", path: "/api/2.0/concurrent-first" }),
        secondClient.request({ method: "GET", path: "/api/2.0/concurrent-second" }),
        firstClient.modelServing.listInferenceEndpoints({}),
        secondClient.modelServing.listInferenceEndpoints({}),
      ]);
      const waiter = await firstClient.jobs.runNow({ jobId: 1n });
      assert.equal(await waiter.done(), true);
      assert.equal(
        firstHeaderCalls,
        5,
        JSON.stringify(
          requests.map(({ request }) => ({
            url: request.url,
            authorization: request.headers.get("authorization"),
          })),
        ),
      );
      assert.equal(secondHeaderCalls, 3);
      const authenticatedHeaders = new Headers();
      await firstClient.authenticate(authenticatedHeaders);
      assert.equal(authenticatedHeaders.get("authorization"), "Bearer first-token-6");
      assert.equal(authenticatedHeaders.get("x-databricks-workspace-id"), "1234567890123456");

      await globalThis.fetch("https://profile.example.com/api/2.0/outside", {
        headers: {
          authorization: "Bearer outside-token",
          "x-databricks-workspace-id": "outside-workspace",
        },
      });

      process.env.DATABRICKS_HOST = "https://profile.example.com";
      process.env.DATABRICKS_WORKSPACE_ID = "1234567890123456";
      const serviceClient = createWorkspaceClient(
        createNativeWorkspaceClient({
          host: "https://profile.example.com",
          token: "service-token",
        }),
      );
      ServiceContext.reset();
      await ServiceContext.initialize({ warehouseId: false }, serviceClient);
      const caller = ServiceContext.createCallerContext("obo-token", "user-1");
      const oboResponse = await caller.client.request({
        method: "GET",
        path: "/api/2.0/obo",
      });
      await oboResponse.body?.cancel();

      assertHeaders(requests, "/api/2.0/raw", {
        origin: "https://profile.example.com",
        authorization: "Bearer profile-token",
        workspaceId: "1234567890123456",
      });
      assertHeaders(requests, "/api/2.0/serving-endpoints", {
        origin: "https://profile.example.com",
        authorization: "Bearer profile-token",
        workspaceId: "1234567890123456",
      });
      assertHeaders(requests, "/api/2.2/jobs/runs/list", {
        origin: "https://profile.example.com",
        authorization: "Bearer profile-token",
        workspaceId: "1234567890123456",
      });
      assertHeaders(requests, "/api/2.0/native", {
        origin: "https://profile.example.com",
        authorization: "Bearer native-token",
        workspaceId: "1234567890123456",
      });
      assertHeaders(requests, "/api/2.0/serving-endpoints", {
        origin: "https://profile.example.com",
        authorization: "Bearer native-token",
        workspaceId: "1234567890123456",
      });
      // The two concurrent calls per client draw tokens 2 and 3 in scheduler order.
      assertHeaders(requests, "/api/2.0/concurrent-first", {
        origin: "https://profile.example.com",
        authorization: /^Bearer first-token-[23]$/,
        workspaceId: "1234567890123456",
      });
      assertHeaders(requests, "/api/2.0/concurrent-second", {
        origin: "https://second.example.com",
        authorization: /^Bearer second-token-[23]$/,
        workspaceId: "2222222222222222",
      });
      assertHeaders(requests, "/api/2.2/jobs/run-now", {
        origin: "https://profile.example.com",
        authorization: "Bearer first-token-4",
        workspaceId: "1234567890123456",
      });
      assertHeaders(requests, "/api/2.2/jobs/runs/get", {
        origin: "https://profile.example.com",
        authorization: "Bearer first-token-5",
        workspaceId: "1234567890123456",
      });
      assertHeaders(requests, "/api/2.0/serving-endpoints", {
        origin: "https://profile.example.com",
        authorization: /^Bearer first-token-[23]$/,
        workspaceId: "1234567890123456",
      });
      assertHeaders(requests, "/api/2.0/serving-endpoints", {
        origin: "https://second.example.com",
        authorization: /^Bearer second-token-[23]$/,
        workspaceId: "2222222222222222",
      });
      assertHeaders(requests, "/api/2.0/obo", {
        origin: "https://profile.example.com",
        authorization: "Bearer obo-token",
        workspaceId: "1234567890123456",
      });
      assertHeaders(requests, "/api/2.0/outside", {
        origin: "https://profile.example.com",
        authorization: "Bearer outside-token",
        workspaceId: "outside-workspace",
      });
      assert.equal(existingHookCalls, requests.length);
      assert.ok(laterHookCalls > 0);
      const concurrentRequest = requests.find(
        ({ request }) => new URL(request.url).pathname === "/api/2.0/concurrent-first",
      )?.request;
      assert.ok(concurrentRequest);
      assert.equal(concurrentRequest.headers.get("x-existing-fetch-hook"), "preserved");
      assert.equal(concurrentRequest.headers.get("x-later-fetch-hook"), "preserved");
    } finally {
      ServiceContext.reset();
      globalThis.fetch = originalFetch;
      for (const key of DATABRICKS_ENVIRONMENT_KEYS) {
        const previous = previousEnvironment[key];
        if (previous === undefined) delete process.env[key];
        else process.env[key] = previous;
      }
      await rm(directory, { recursive: true, force: true });
    }
  });
});

function authClient(host: string, workspaceId: string, nextToken: () => string): AuthClient {
  return {
    host,
    workspaceId,
    profile: undefined,
    accountId: undefined,
    target: "workspace",
    authType: "pat",
    principal: "test",
    async token() {
      return { accessToken: nextToken(), tokenType: "Bearer", scopes: [] };
    },
    async headers() {
      return {
        authorization: `Bearer ${nextToken()}`,
        "x-databricks-workspace-id": workspaceId,
      };
    },
    async logout() {},
  } as AuthClient;
}

function assertHeaders(
  requests: readonly RecordedRequest[],
  path: string,
  expected: { origin: string; authorization: string | RegExp; workspaceId: string },
): void {
  const matching = requests.find(({ request }) => {
    const url = new URL(request.url);
    const authorization = request.headers.get("authorization") ?? "";
    return (
      url.pathname === path &&
      url.origin === expected.origin &&
      (typeof expected.authorization === "string"
        ? authorization === expected.authorization
        : expected.authorization.test(authorization))
    );
  });
  assert.ok(
    matching,
    `No request was recorded for ${expected.authorization} at ${expected.origin}${path}`,
  );
  const request = matching.request;
  assert.equal(request.headers.get("x-databricks-workspace-id"), expected.workspaceId);
}
