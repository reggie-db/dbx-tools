import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AuthType } from "@dbx-tools/shared-auth";

import {
  createWorkspaceClient,
  refreshWorkspaceClientAuthentication,
  tryGetWorkspaceName,
  waitForWorkspaceAuth,
  type WorkspaceClient,
} from "../src/workspace-client.ts";

function fakeClient(me: () => Promise<{ userName: string }>): WorkspaceClient {
  return { currentUser: { me } } as unknown as WorkspaceClient;
}

describe("waitForWorkspaceAuth", () => {
  it("retries the current-user lookup until it succeeds", async () => {
    let calls = 0;
    const client = fakeClient(async () => {
      calls += 1;
      if (calls < 3) throw new Error("RBAC: access denied");
      return { userName: "user@example.com" };
    });

    const me = await waitForWorkspaceAuth(client, { delaysMs: [1] });

    assert.equal(me.userName, "user@example.com");
    assert.equal(calls, 3);
  });

  it("stops waiting when the signal aborts", async () => {
    const controller = new AbortController();
    let calls = 0;
    const client = fakeClient(async () => {
      calls += 1;
      controller.abort(new Error("stopped"));
      throw new Error("RBAC: access denied");
    });

    await assert.rejects(
      () => waitForWorkspaceAuth(client, { delaysMs: [60_000], signal: controller.signal }),
      /stopped/,
    );
    assert.equal(calls, 1);
  });
});

describe("workspace display name", () => {
  it("reads the workspace name from the matching Accounts API resource", async () => {
    let request!: Request;
    const name = await tryGetWorkspaceName({
      auth: {
        profile: "RACETRAC-DEV",
        host: "https://dbc-example.cloud.databricks.com",
        accountId: "account-id",
        workspaceId: "1234567890123456",
        target: "workspace",
        authType: "databricks-cli",
        principal: "RACETRAC-DEV",
        token: async () => {
          throw new Error("not used");
        },
        headers: async () => ({ authorization: "Bearer account-token" }),
        logout: async () => undefined,
      },
      fetch: Object.assign(
        async (input: string | URL | Request, init?: RequestInit) => {
          request =
            input instanceof Request ? new Request(input, init) : new Request(String(input), init);
          return Response.json({ workspace_name: "RaceTrac Development", extra: true });
        },
        { preconnect: fetch.preconnect },
      ),
    });

    assert.equal(name, "RaceTrac Development");
    assert.equal(
      request.url,
      "https://accounts.cloud.databricks.com/api/2.0/accounts/account-id/workspaces/1234567890123456",
    );
    assert.equal(request.headers.get("authorization"), "Bearer account-token");
  });

  it("silently falls back when account metadata is unavailable or inaccessible", async () => {
    const auth = {
      profile: "RACETRAC-DEV",
      host: "https://dbc-example.cloud.databricks.com",
      target: "workspace",
      authType: "databricks-cli",
      principal: "RACETRAC-DEV",
      token: async () => {
        throw new Error("not used");
      },
      headers: async () => ({ authorization: "Bearer workspace-token" }),
      logout: async () => undefined,
    } as const;
    assert.equal(await tryGetWorkspaceName({ auth }), undefined);
    assert.equal(
      await tryGetWorkspaceName({
        auth: { ...auth, accountId: "account-id", workspaceId: "123" },
        fetch: Object.assign(async () => new Response(null, { status: 403 }), {
          preconnect: fetch.preconnect,
        }),
      }),
      undefined,
    );
  });
});

describe("Databricks workspace client authentication", () => {
  it("delegates SDK authentication to the selected dbx-tools auth client", async () => {
    const client = await createWorkspaceClient({
      profile: "SELECTED",
      host: "https://example.cloud.databricks.com",
      workspaceId: "1234567890123456",
      authType: AuthType.PersonalAccessToken,
      accessToken: "profile-token",
    });
    const headers = new Headers();

    await client.config.authenticate(headers);

    assert.equal(headers.get("authorization"), "Bearer profile-token");
    assert.equal(headers.get("x-databricks-workspace-id"), "1234567890123456");
    assert.equal(await refreshWorkspaceClientAuthentication(client), true);
  });
});
