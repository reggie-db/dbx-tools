import assert from "node:assert/strict";
import { getCallerContext, runInCallerContext, type WorkspaceClient } from "@databricks/appkit";
import {
  createMockWorkspaceClient,
  createTestPluginContext,
  getListeningPort,
  getMock,
  runWithRequestContext,
} from "@databricks/appkit/testing";
import { genieRoutePath, MASTRA_ROUTES } from "@dbx-tools/shared-mastra";
import express from "express";
import { afterEach, describe, it, vi } from "vitest";
import { GENIE_DIAGNOSTIC_CACHE_TTL_MS, genieDiagnosticLink, MastraPlugin } from "../index.ts";

const host = "https://adb-2548836972759138.18.azuredatabricks.net";

function asCaller<T>(client: WorkspaceClient, userId: string, operation: () => T) {
  return runInCallerContext(
    { client, principal: { type: "user", userId }, workspaceId: Promise.resolve("workspace-1") },
    operation,
  );
}

afterEach(() => vi.useRealTimers());

describe("Genie diagnostic capability", () => {
  it("requires native CAN MANAGE, caches by caller and space, and expires revocations", async () => {
    let allowed = true;
    const client = createMockWorkspaceClient({
      config: { host },
      responses: {
        "genie.genieListConversations": (
          ...[request, options]: Parameters<WorkspaceClient["genie"]["genieListConversations"]>
        ) => {
          assert.deepEqual(request, { spaceId: request.spaceId, includeAll: true, pageSize: 1 });
          assert.ok(options?.signal);
          if (!allowed) throw new Error("Permission denied: private workspace details");
          return { conversations: [] };
        },
      },
    });
    const probe = getMock(client, "genie.genieListConversations");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T15:00:00Z"));
    const link = (user: string, space = "cache-space") =>
      asCaller(client, user, () => genieDiagnosticLink(space, "chat/one"));
    assert.deepEqual(await link("manager"), {
      url: `${host}/genie/rooms/cache-space/chats/chat%2Fone`,
    });
    allowed = false;
    assert.ok((await link("manager")).url);
    assert.equal(probe.mock.calls.length, 1);
    assert.deepEqual(await link("viewer"), { url: null });
    assert.deepEqual(await link("manager", "other-space"), { url: null });
    assert.equal(probe.mock.calls.length, 3);
    vi.setSystemTime(Date.now() + GENIE_DIAGNOSTIC_CACHE_TTL_MS + 1);
    assert.deepEqual(await link("manager"), { url: null });
    assert.equal(probe.mock.calls.length, 4);
    assert.deepEqual(await link("manager"), { url: null });
    assert.equal(probe.mock.calls.length, 4);
  });

  it("fails closed for unsupported, canceled, failed, malformed, and service identities", async () => {
    const unsupported = createMockWorkspaceClient({ config: { host }, strict: true });
    assert.deepEqual(
      await asCaller(unsupported, "unsupported", () => genieDiagnosticLink("unsupported", "chat")),
      { url: null },
    );
    const canceled = new AbortController();
    canceled.abort();
    assert.deepEqual(
      await asCaller(unsupported, "canceled", () =>
        genieDiagnosticLink("space", "chat", canceled.signal),
      ),
      { url: null },
    );
    assert.deepEqual(
      await asCaller(unsupported, "malformed", () => genieDiagnosticLink("space", " ")),
      { url: null },
    );
    await runWithRequestContext(
      async () => {
        assert.equal(getCallerContext(), undefined);
        assert.deepEqual(await genieDiagnosticLink("space", "chat"), { url: null });
      },
      { serviceDatabricksClient: unsupported },
    );
    const during = new AbortController();
    const client = createMockWorkspaceClient({
      config: { host },
      responses: {
        "genie.genieListConversations": () => {
          during.abort();
          return { conversations: [] };
        },
      },
    });
    assert.deepEqual(
      await asCaller(client, "during", () => genieDiagnosticLink("space", "chat", during.signal)),
      { url: null },
    );
  });
});

describe("native published Genie diagnostic route", () => {
  it("uses OBO even in service-principal mode and never exposes upstream failures", async () => {
    let allowed = true;
    const userClient = createMockWorkspaceClient({
      config: { host },
      responses: {
        "genie.genieListConversations": () => {
          assert.equal(getCallerContext()?.principal.userId, "viewer-1");
          if (!allowed) throw new Error("Private token and SQL connection details");
          return { conversations: [] };
        },
      },
    });
    const serviceClient = createMockWorkspaceClient({ strict: true });
    const fixture = createTestPluginContext();
    const plugin = await fixture.attach(
      new MastraPlugin({
        genieSpaces: { sales: "route-space" },
        genieIdentity: "service-principal",
        telemetry: false,
        retry: { enabled: false },
      }),
    );
    const app = express();
    const router = express.Router();
    plugin.injectRoutes(router);
    app.use(router);
    const server = app.listen(0, "127.0.0.1");
    const port = await getListeningPort(server);
    const path = genieRoutePath("sales", MASTRA_ROUTES.threads, "chat-1", MASTRA_ROUTES.diagnostic);
    const url = `http://127.0.0.1:${port}${path}`;
    try {
      await runWithRequestContext(
        async () => {
          const headers = {
            "x-forwarded-access-token": "user-token",
            "x-forwarded-user": "viewer-1",
          };
          const response = await fetch(url, { headers });
          assert.equal(response.status, 200);
          assert.equal(response.headers.get("cache-control"), "private, no-store");
          assert.deepEqual(await response.json(), {
            url: `${host}/genie/rooms/route-space/chats/chat-1`,
          });
          assert.deepEqual(await (await fetch(url)).json(), { url: null });
          allowed = false;
          const denied = await fetch(url, {
            headers: { ...headers, "x-forwarded-user": "viewer-2" },
          });
          assert.deepEqual(await denied.json(), { url: null });
          assert.equal(getMock(serviceClient, "genie.genieListConversations").mock.calls.length, 0);
        },
        { userDatabricksClient: userClient, serviceDatabricksClient: serviceClient },
      );
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
});
