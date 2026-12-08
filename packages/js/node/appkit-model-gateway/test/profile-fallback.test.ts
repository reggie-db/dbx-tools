import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createWorkspaceClient } from "@databricks/appkit";

import {
  modelGatewayRateLimit,
  ProfileFallback,
  type ModelGatewayProfile,
} from "../src/profile-fallback.ts";

describe("model gateway profile fallback", () => {
  it("parses Retry-After headers before Databricks body timing", async () => {
    const rateLimit = await modelGatewayRateLimit(
      Response.json(
        {
          error: {
            message: "Rate limit exceeded",
            retry_after: "15",
            error_code: "REQUEST_LIMIT_EXCEEDED",
          },
        },
        { status: 429, headers: { "retry-after": "3" } },
      ),
      0,
    );

    assert.deepEqual(rateLimit, {
      retryAfterMs: 3_000,
      source: "header",
      errorCode: "REQUEST_LIMIT_EXCEEDED",
      message: "Rate limit exceeded",
    });
  });

  it("uses a full token window for the live Databricks workspace error", async () => {
    const rateLimit = await modelGatewayRateLimit(
      Response.json(
        {
          error_code: "REQUEST_LIMIT_EXCEEDED",
          message:
            "REQUEST_LIMIT_EXCEEDED: Exceeded workspace long-context tokens per minute rate limit for databricks-gpt-5-6-sol.",
        },
        { status: 429 },
      ),
      0,
    );

    assert.deepEqual(rateLimit, {
      retryAfterMs: 60_000,
      source: "workspace-token-window",
      errorCode: "REQUEST_LIMIT_EXCEEDED",
      message:
        "REQUEST_LIMIT_EXCEEDED: Exceeded workspace long-context tokens per minute rate limit for databricks-gpt-5-6-sol.",
    });
  });

  it("applies local cooldown policy, upstream-hint choice, and safety bounds", async () => {
    const response = Response.json(
      { error: { message: "Rate limit exceeded", retry_after: 20 } },
      { status: 429, headers: { "retry-after": "30" } },
    );
    assert.equal(
      (
        await modelGatewayRateLimit(response, 0, {
          upstreamHints: "prefer",
          minimumMs: 40_000,
          maximumMs: 50_000,
        })
      ).retryAfterMs,
      40_000,
    );
    assert.deepEqual(
      await modelGatewayRateLimit(response, 0, {
        upstreamHints: "ignore",
        defaultMs: 7_000,
      }),
      {
        retryAfterMs: 7_000,
        source: "default",
        message: "Rate limit exceeded",
      },
    );
  });

  it("falls back in order and returns to the primary after cooldown", async () => {
    let now = 1_000;
    const profiles = [profile("PRIMARY"), profile("SECONDARY"), profile("TERTIARY")];
    const fallback = new ProfileFallback(profiles, { now: () => now });
    const calls: string[] = [];
    const states: string[] = [];
    let primaryRateLimited = true;

    const send = async (candidate: ModelGatewayProfile) => {
      calls.push(candidate.profile!);
      if (candidate.profile === "PRIMARY" && primaryRateLimited) {
        return Response.json(
          { error: { message: "Rate limit exceeded", retry_after: 30 } },
          { status: 429 },
        );
      }
      return Response.json({ profile: candidate.profile });
    };

    const options = {
      onRateLimit: (observation: { readonly state: string }) => states.push(observation.state),
    };
    assert.equal((await fallback.request("model", signal(), send, options)).status, 200);
    assert.deepEqual(calls, ["PRIMARY", "SECONDARY"]);
    assert.deepEqual(states, ["limited"]);

    calls.length = 0;
    assert.equal((await fallback.request("model", signal(), send, options)).status, 200);
    assert.deepEqual(calls, ["SECONDARY"]);
    assert.deepEqual(states, ["limited"]);

    now += 30_000;
    primaryRateLimited = false;
    calls.length = 0;
    assert.equal((await fallback.request("model", signal(), send, options)).status, 200);
    assert.deepEqual(calls, ["PRIMARY"]);
    assert.deepEqual(states, ["limited", "recovered"]);
  });

  it("shares cooldowns across profiles for the same workspace and model", async () => {
    const profiles = [
      profile("PRIMARY", "https://workspace-a.example"),
      profile("SAME-WORKSPACE", "https://workspace-a.example/"),
      profile("OTHER-WORKSPACE", "https://workspace-b.example"),
    ];
    const fallback = new ProfileFallback(profiles);
    const calls: string[] = [];

    const response = await fallback.request("model-a", signal(), async (candidate) => {
      calls.push(candidate.profile!);
      if (candidate.profile === "PRIMARY") {
        return Response.json(
          { error: { message: "Rate limit exceeded", retry_after: 30 } },
          { status: 429 },
        );
      }
      return Response.json({ profile: candidate.profile });
    });

    assert.equal(response.status, 200);
    assert.deepEqual(calls, ["PRIMARY", "OTHER-WORKSPACE"]);

    calls.length = 0;
    await fallback.request("model-b", signal(), async (candidate) => {
      calls.push(candidate.profile!);
      return Response.json({ profile: candidate.profile });
    });
    assert.deepEqual(calls, ["PRIMARY"]);
  });

  it("rehosts and reauthenticates translated requests before canceling a 429 body", async () => {
    let rateLimitedResponse: Response | undefined;
    const requests: { readonly url: string; readonly authorization: string | null }[] = [];
    const attempts: Array<{ readonly profileIndex: number; readonly status: number }> = [];
    const rateLimits: Array<{
      readonly profileIndex: number;
      readonly state: string;
      readonly retryAfterMs?: number;
      readonly retryAfterSource?: string;
    }> = [];
    const profiles = [
      authenticatedProfile("PRIMARY", "https://workspace-a.example", "primary-token"),
      authenticatedProfile("SECONDARY", "https://workspace-b.example", "secondary-token"),
    ];
    const fallback = new ProfileFallback(profiles, {
      fetch: async (input, init) => {
        const headers = new Headers(init?.headers);
        requests.push({
          url: input.toString(),
          authorization: headers.get("authorization"),
        });
        if (requests.length === 1) {
          rateLimitedResponse = Response.json(
            { message: "Rate limit exceeded" },
            { status: 429, headers: { "retry-after": "30" } },
          );
          return rateLimitedResponse;
        }
        return Response.json({ ok: true });
      },
    });

    const response = await fallback.createFetch("model-a", {
      onAttempt: ({ profileIndex, status }) => attempts.push({ profileIndex, status }),
      onRateLimit: (observation) =>
        rateLimits.push({
          profileIndex: observation.profileIndex,
          state: observation.state,
          ...(observation.state === "limited"
            ? {
                retryAfterMs: observation.retryAfterMs,
                retryAfterSource: observation.retryAfterSource,
              }
            : {}),
        }),
    })("https://provider.example/serving-endpoints/model-a/invocations?stream=true", {
      method: "POST",
      headers: {
        authorization: "Bearer original-token",
        "content-type": "application/json",
      },
      body: JSON.stringify({ input: "hello" }),
    });

    assert.equal(response.status, 200);
    assert.equal(rateLimitedResponse?.bodyUsed, true);
    assert.deepEqual(requests, [
      {
        url: "https://workspace-a.example/serving-endpoints/model-a/invocations?stream=true",
        authorization: "Bearer primary-token",
      },
      {
        url: "https://workspace-b.example/serving-endpoints/model-a/invocations?stream=true",
        authorization: "Bearer secondary-token",
      },
    ]);
    assert.deepEqual(attempts, [
      { profileIndex: 0, status: 429 },
      { profileIndex: 1, status: 200 },
    ]);
    assert.deepEqual(rateLimits, [
      {
        profileIndex: 0,
        state: "limited",
        retryAfterMs: 30_000,
        retryAfterSource: "header",
      },
    ]);
  });

  it("accepts URL inputs and preserves native fetch APIs", async () => {
    let received: string | undefined;
    const fallback = new ProfileFallback(
      [
        authenticatedProfile("PRIMARY", "https://workspace-a.example", "primary-token"),
        authenticatedProfile("SECONDARY", "https://workspace-b.example", "secondary-token"),
      ],
      {
        fetch: async (input) => {
          received = input instanceof Request ? input.url : input.toString();
          return Response.json({ ok: true });
        },
      },
    );
    const wrapped = fallback.createFetch("model-a");
    for (const key of Reflect.ownKeys(globalThis.fetch)) {
      assert.equal(Reflect.get(wrapped, key), Reflect.get(globalThis.fetch, key));
    }

    await wrapped(new URL("https://provider.example/model-a?stream=true"));
    assert.equal(received, "https://workspace-a.example/model-a?stream=true");
  });

  it("waits for the earliest existing cooldown when every profile is paused", async () => {
    let now = 0;
    const sleeps: number[] = [];
    const profiles = [profile("PRIMARY"), profile("SECONDARY")];
    const fallback = new ProfileFallback(profiles, {
      now: () => now,
      sleep: async (delayMs) => {
        sleeps.push(delayMs);
        now += delayMs;
      },
    });
    const firstCalls: string[] = [];
    const first = await fallback.request("model", signal(), async (candidate) => {
      firstCalls.push(candidate.profile!);
      return Response.json(
        {
          error: {
            message: "Rate limit exceeded",
            retry_after: candidate.profile === "PRIMARY" ? 5 : 8,
          },
        },
        { status: 429 },
      );
    });
    assert.equal(first.status, 429);
    assert.deepEqual(firstCalls, ["PRIMARY", "SECONDARY"]);

    const secondCalls: string[] = [];
    const second = await fallback.request("model", signal(), async (candidate) => {
      secondCalls.push(candidate.profile!);
      return Response.json({ profile: candidate.profile });
    });
    assert.equal(second.status, 200);
    assert.deepEqual(sleeps, [5_000]);
    assert.deepEqual(secondCalls, ["PRIMARY"]);
  });

  it("honors an explicit profile subset and waits when cooling targets are not skipped", async () => {
    let now = 0;
    const sleeps: number[] = [];
    const profiles = [profile("PRIMARY"), profile("SECONDARY")];
    const fallback = new ProfileFallback(profiles, {
      now: () => now,
      sleep: async (delayMs) => {
        sleeps.push(delayMs);
        now += delayMs;
      },
    });
    await fallback.requestAvailable(
      "model",
      signal(),
      async () => Response.json({ message: "limited", retry_after: 5 }, { status: 429 }),
      { profiles: profiles.slice(0, 1) },
    );

    const calls: string[] = [];
    const result = await fallback.requestAvailable(
      "model",
      signal(),
      async (candidate) => {
        calls.push(candidate.profile!);
        return Response.json({ ok: true });
      },
      { profiles: profiles.slice(0, 1), skipCooling: false },
    );

    assert.equal(result.response?.status, 200);
    assert.deepEqual(sleeps, [5_000]);
    assert.deepEqual(calls, ["PRIMARY"]);
  });

  it("admits one half-open probe while concurrent requests continue without waiting", async () => {
    let now = 0;
    const candidate = profile("PRIMARY");
    const fallback = new ProfileFallback([candidate], { now: () => now });
    await fallback.requestAvailable("model", signal(), async () =>
      Response.json({ message: "limited", retry_after: 1 }, { status: 429 }),
    );
    now = 1_000;

    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    const probe = fallback.requestAvailable("model", signal(), async () => {
      await blocked;
      return Response.json({ ok: true });
    });
    const concurrent = await fallback.requestAvailable("model", signal(), async () => {
      throw new Error("concurrent request must not join the half-open probe");
    });

    assert.equal(concurrent.response, undefined);
    assert.equal(concurrent.exhausted, true);
    release();
    assert.equal((await probe).response?.status, 200);
  });
});

function profile(
  name: string,
  workspace = `https://${name.toLowerCase()}.example`,
): ModelGatewayProfile {
  return authenticatedProfile(name, workspace, `${name}-token`);
}

function authenticatedProfile(name: string, workspace: string, token: string): ModelGatewayProfile {
  return {
    profile: name,
    workspace,
    client: createWorkspaceClient({ host: workspace, token }),
  };
}

function signal(): AbortSignal {
  return new AbortController().signal;
}
