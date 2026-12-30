import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type CallerContext,
  getCallerContext,
  IdentityExpiredError,
  runInCallerContext,
  type WorkspaceClient,
} from "@databricks/appkit";

import {
  type CallerToolContext,
  type CallerUser,
  CredentialExpiry,
  credentialExpiry,
  MASTRA_AUTH_MODE_KEY,
  MASTRA_USER_KEY,
  ReauthRequiredError,
  resolveCaller,
  stampedCaller,
  withCaller,
} from "../src/caller.ts";

const NOW = 1_700_000_000_000;
const now = () => NOW;

const client = (name: string) =>
  ({ name, authenticate: async () => {} }) as unknown as WorkspaceClient;

function callerContext(userId: string): CallerContext {
  return {
    client: client(userId),
    principal: { type: "user", userId, userEmail: `${userId}@example.com` },
    workspaceId: Promise.resolve("1"),
  };
}

const appContext = {
  client: client("app"),
  serviceUserId: "app",
  workspaceId: Promise.resolve("1"),
};

function requestContext(user?: CallerUser, authMode?: string) {
  const values = new Map<string, unknown>();
  if (user) values.set(MASTRA_USER_KEY, user);
  if (authMode) values.set(MASTRA_AUTH_MODE_KEY, authMode);
  return values;
}

function userContext(userId: string, expiresInMs = 60 * 60_000) {
  return requestContext(
    {
      id: userId,
      executionContext: callerContext(userId),
      expiry: new CredentialExpiry(NOW + expiresInMs),
    },
    "obo",
  );
}

function toolContext(context: Map<string, unknown>, resumeData?: unknown) {
  const suspensions: unknown[] = [];
  const tool: CallerToolContext = {
    requestContext: context,
    agent: {
      suspend: async (payload) => {
        suspensions.push(payload);
      },
      ...(resumeData === undefined ? {} : { resumeData }),
    },
  };
  return { tool, suspensions };
}

const options = { tool: "query", policy: "obo-required", now } as const;

describe("resolveCaller", () => {
  it("resolves the stamped user without any ambient context", () => {
    assert.equal(getCallerContext(), undefined);
    const caller = resolveCaller(userContext("alice"), { policy: "obo-required" });
    assert.equal(caller.auth, "obo");
    assert.equal(caller.userId, "alice");
    assert.equal(caller.userEmail, "alice@example.com");
  });

  it("prefers the stamped user over another ambient caller", () => {
    runInCallerContext(callerContext("bob"), () => {
      assert.equal(
        resolveCaller(userContext("alice"), { policy: "obo-preferred" }).userId,
        "alice",
      );
      assert.equal(resolveCaller(undefined, { policy: "obo-required" }).userId, "bob");
      for (const policy of ["obo-required", "obo-preferred"] as const) {
        const caller = resolveCaller(requestContext(), {
          policy,
          serviceClient: () => appContext.client,
        });
        assert.equal(caller.userId, "bob");
      }
    });
  });

  it("never gives an obo-required caller the service principal", () => {
    const sources = [
      undefined,
      requestContext(),
      requestContext({ id: "forwarded", executionContext: appContext }, "service-principal"),
    ];
    for (const source of sources) {
      assert.throws(
        () =>
          resolveCaller(source, {
            policy: "obo-required",
            serviceClient: () => appContext.client,
          }),
        ReauthRequiredError,
      );
    }
  });

  it("refuses to continue a user's run without the user's credential", () => {
    const lost = [
      requestContext(undefined, "obo"),
      requestContext({
        id: "alice",
        executionContext: JSON.parse(JSON.stringify(callerContext("alice"))) as CallerContext,
      }),
    ];
    for (const source of lost) {
      for (const policy of ["obo-required", "obo-preferred"] as const) {
        assert.throws(
          () => resolveCaller(source, { policy, serviceClient: () => appContext.client }),
          ReauthRequiredError,
        );
      }
    }
  });

  it("uses the app client where the policy allows it", () => {
    const serviceClient = () => appContext.client;
    for (const policy of ["obo-preferred", "service-principal"] as const) {
      const caller = resolveCaller(undefined, { policy, serviceClient });
      assert.equal(caller.auth, "service-principal");
      assert.equal(caller.client, appContext.client);
    }
  });

  it("keeps expiry out of anything serialized", async () => {
    const token = `h.${Buffer.from(JSON.stringify({ exp: NOW / 1_000 + 90 })).toString("base64url")}.s`;
    const context: CallerContext = {
      ...callerContext("alice"),
      client: {
        authenticate: async (headers: Headers) => headers.set("authorization", `Bearer ${token}`),
      } as unknown as WorkspaceClient,
    };
    const expiry = await credentialExpiry(context, NOW);
    assert.equal(expiry?.covers(89_000, NOW), true);
    assert.equal(expiry?.covers(90_000, NOW), false);
    assert.equal(JSON.stringify({ expiry }), "{}");
    assert.equal(await credentialExpiry(appContext, NOW), undefined);
  });
});

describe("withCaller", () => {
  it("runs in the resolved user's scope and keeps two users apart", async () => {
    const release = Promise.withResolvers<void>();
    const run = (userId: string) =>
      withCaller(toolContext(userContext(userId)).tool, options, async () => {
        await release.promise;
        return getCallerContext()?.principal.userId;
      });
    const calls = Promise.all([run("alice"), run("bob")]);
    release.resolve();
    assert.deepEqual(await calls, ["alice", "bob"]);
  });

  it("suspends before running when the credential cannot cover the budget", async () => {
    const { tool, suspensions } = toolContext(userContext("alice", 60_000));
    let ran = false;
    const result = await withCaller(tool, { ...options, budgetMs: 45_000 }, () => (ran = true));
    assert.equal(result, undefined);
    assert.equal(ran, false);
    assert.deepEqual(suspensions, [{ reason: "reauth-required", trigger: "expiring" }]);
  });

  it("guards parallel calls of one step by their own budgets", async () => {
    const context = userContext("alice", 90_000);
    const short = toolContext(context);
    const long = toolContext(context);
    const results = await Promise.all([
      withCaller(short.tool, { ...options, budgetMs: 10_000 }, () => "short"),
      withCaller(long.tool, { ...options, budgetMs: 120_000 }, () => "long"),
    ]);
    assert.deepEqual(results, ["short", undefined]);
    assert.equal(short.suspensions.length, 0);
    assert.equal(long.suspensions.length, 1);
  });

  it("runs identity-only tools with an expired credential", async () => {
    const { tool, suspensions } = toolContext(userContext("alice", -1));
    assert.equal(await withCaller(tool, { ...options, budgetMs: false }, () => "sent"), "sent");
    assert.equal(suspensions.length, 0);
  });

  it("suspends a replay-safe call when Databricks rejects the credential", async () => {
    const rejected = () => {
      throw new Error("query failed", { cause: new IdentityExpiredError() });
    };
    const read = toolContext(userContext("alice"));
    assert.equal(
      await withCaller(read.tool, { ...options, replaySafe: true }, rejected),
      undefined,
    );
    assert.deepEqual(read.suspensions, [{ reason: "reauth-required", trigger: "rejected" }]);

    const write = toolContext(userContext("alice"));
    await assert.rejects(withCaller(write.tool, options, rejected), /query failed/);
    assert.equal(write.suspensions.length, 0);
  });

  it("converts a raw 401 thrown inside the user scope", async () => {
    const { tool, suspensions } = toolContext(userContext("alice"));
    await withCaller(tool, { ...options, replaySafe: true }, async () => {
      throw Object.assign(new Error("unauthorized"), { statusCode: 401 });
    });
    assert.equal(suspensions.length, 1);
  });

  it("reads a model error's 403 invalid token as a rejected credential", async () => {
    // AI SDK model errors keep the response apart from the message.
    const modelError = (response: object) =>
      Object.assign(new Error("Forbidden"), { statusCode: 403 }, response);
    const expired = 'Bearer error="invalid_token", error_description="The access token expired"';
    for (const response of [
      { responseHeaders: { "www-authenticate": expired }, responseBody: "Invalid Token" },
      { responseBody: "Invalid Token" },
    ]) {
      const { tool, suspensions } = toolContext(userContext("alice"));
      await withCaller(tool, { ...options, replaySafe: true }, async () => {
        throw new Error("model call failed", { cause: modelError(response) });
      });
      assert.equal(suspensions.length, 1);
    }

    const denied = toolContext(userContext("alice"));
    await assert.rejects(
      withCaller(denied.tool, { ...options, replaySafe: true }, async () => {
        throw modelError({ responseBody: "User does not have permission on this endpoint" });
      }),
      /Forbidden/,
    );
    assert.equal(denied.suspensions.length, 0);
  });

  it("fails rather than suspending again after a continuation", async () => {
    const { tool, suspensions } = toolContext(userContext("alice", 1_000), { reauthorized: true });
    await assert.rejects(
      withCaller(tool, options, () => "ran"),
      ReauthRequiredError,
    );
    tool.requestContext = userContext("alice");
    await assert.rejects(
      withCaller(tool, { ...options, replaySafe: true }, () => {
        throw new IdentityExpiredError();
      }),
      ReauthRequiredError,
    );
    assert.equal(suspensions.length, 0);
  });

  it("never continues as the service principal", async () => {
    const { tool } = toolContext(
      requestContext({ id: "alice", executionContext: appContext }, "service-principal"),
      { reauthorized: true },
    );
    await assert.rejects(
      withCaller(tool, { ...options, policy: "obo-preferred" }, () => "ran"),
      ReauthRequiredError,
    );
  });

  it("leaves a stamped caller readable after the ambient scope is gone", () => {
    const context = runInCallerContext(callerContext("alice"), () => userContext("alice"));
    assert.equal(stampedCaller(context)?.userId, "alice");
  });
});
