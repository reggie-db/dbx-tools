import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MODEL_GATEWAY_DEFAULTS,
  resolveRateLimitCooldownPolicy,
} from "@dbx-tools/shared-model-gateway";

import {
  isProfileUnavailableError,
  modelGatewayRateLimit,
  ProfileFallback,
  observeProfileAttempt,
  type ModelGatewayProfile,
  type ProfileAttemptObservation,
  type ProfileWaitObservation,
} from "../src/profile-fallback.ts";

const POLICY = resolveRateLimitCooldownPolicy(MODEL_GATEWAY_DEFAULTS, "model");

describe("model gateway profile fallback", () => {
  it("executes native values through ordered profiles and preserves non-retryable errors", async () => {
    const fallback = new ProfileFallback([profile("PRIMARY"), profile("SECONDARY")]);
    const attempted: number[] = [];
    const value = await fallback
      .dispatchAvailable("model", signal(), async (_profile, index) => {
        attempted.push(index);
        if (index === 0) throw authError("input rejected");
        return { value: "native result", status: 200 };
      })
      .then(({ value }) => value);
    assert.equal(value, "native result");
    assert.deepEqual(attempted, [0, 1]);
    const failure = new Error("provider error");
    await assert.rejects(
      fallback.dispatchAvailable("model-2", signal(), async () => {
        throw failure;
      }),
      (error: unknown) => error === failure,
    );
  });

  it("skips profiles that do not serve a model without changing profile indexes", async () => {
    const fallback = new ProfileFallback([profile("PRIMARY"), profile("SECONDARY")]);
    const attempted: number[] = [];
    const result = await fallback.requestAvailable(
      "databricks-gpt-6-3-astra",
      signal(),
      async (_profile, index) => {
        attempted.push(index);
        return Response.json({ ok: true });
      },
      { eligible: (_profile, index) => index === 1 },
    );
    assert.deepEqual(attempted, [1]);
    assert.equal(result.profileIndex, 1);
    assert.equal(result.response?.status, 200);
  });

  it("times every attempted dispatch and reports headerless failures exactly once", async () => {
    let clock = 12;
    const observations: ProfileAttemptObservation[] = [];
    const starts: number[] = [];
    const options = {
      onAttemptStarted: ({ profileIndex }: Pick<ProfileAttemptObservation, "profileIndex">) => {
        starts.push(profileIndex);
      },
      onAttempt: (observation: ProfileAttemptObservation) => {
        observations.push(observation);
      },
    };
    await observeProfileAttempt(
      "model",
      1,
      signal(),
      async () => {
        clock = 30;
        return new Response(null, { status: 429 });
      },
      options,
      () => clock,
    );
    const failure = new Error("private failure body");
    await assert.rejects(
      observeProfileAttempt(
        "model",
        2,
        signal(),
        async () => {
          clock = 41;
          throw failure;
        },
        options,
        () => clock,
      ),
      (error) => error === failure,
    );
    assert.deepEqual(starts, [1, 2]);
    assert.deepEqual(observations, [
      { model: "model", profileIndex: 1, status: 429, durationMs: 18, errorCategory: "rate-limit" },
      { model: "model", profileIndex: 2, durationMs: 11, errorCategory: "transport" },
    ]);
    assert.doesNotMatch(JSON.stringify(observations), /private/);
  });

  it("does not read a clock for counter-only attempt observers", async () => {
    let counted = 0;
    await observeProfileAttempt(
      "model",
      0,
      signal(),
      async () => new Response(),
      {
        onAttempt: () => {
          counted += 1;
        },
      },
      () => {
        throw new Error("must not time counter-only calls");
      },
    );
    assert.equal(counted, 1);
  });

  it("observes actual cooldown waits and cancellation separately from skipped profiles", async () => {
    let clock = 0;
    let cancel = false;
    const controller = new AbortController();
    const observations: ProfileWaitObservation[] = [];
    const fallback = new ProfileFallback([profile("PRIMARY")], {
      now: () => clock,
      monotonicNow: () => clock,
      sleep: async (delay) => {
        if (cancel) {
          clock += 7;
          controller.abort(new Error("cancel wait"));
          throw controller.signal.reason;
        }
        clock += delay + 2;
      },
    });
    const limited = async () => Response.json({ retry_after: 1 }, { status: 429 });
    await fallback.requestAvailable("model", signal(), limited);
    await fallback.requestAvailable("model", signal(), limited, {
      onWait: (observation) => {
        observations.push(observation);
      },
    });
    assert.equal(observations.length, 0);
    await fallback.requestAvailable("model", signal(), limited, {
      skipCooling: false,
      onWait: (observation) => {
        observations.push(observation);
      },
    });
    assert.deepEqual(observations, [
      { type: "cooldown.wait.started", model: "model", profileIndex: 0, plannedWaitMs: 1000 },
      {
        type: "cooldown.wait.ended",
        model: "model",
        profileIndex: 0,
        plannedWaitMs: 1000,
        durationMs: 1002,
        outcome: "completed",
      },
    ]);
    observations.length = 0;
    cancel = true;
    await assert.rejects(
      fallback.requestAvailable("model", controller.signal, limited, {
        skipCooling: false,
        onWait: (observation) => {
          observations.push(observation);
        },
      }),
    );
    assert.deepEqual(observations, [
      { type: "cooldown.wait.started", model: "model", profileIndex: 0, plannedWaitMs: 1000 },
      {
        type: "cooldown.wait.ended",
        model: "model",
        profileIndex: 0,
        plannedWaitMs: 1000,
        durationMs: 7,
        outcome: "aborted",
      },
    ]);
  });

  it("attributes an all-cooling pool wait to the earliest eligible profile", async () => {
    let clock = 0;
    const observations: ProfileWaitObservation[] = [];
    const fallback = new ProfileFallback([profile("PRIMARY"), profile("SECONDARY")], {
      now: () => clock,
      monotonicNow: () => clock,
      sleep: async (delay) => {
        clock += delay;
      },
    });
    await fallback.request("model", signal(), async (candidate) =>
      Response.json({ retry_after: candidate.profile === "PRIMARY" ? 8 : 5 }, { status: 429 }),
    );
    const response = await fallback.request(
      "model",
      signal(),
      async () => Response.json({ ok: true }),
      {
        onWait: (observation) => {
          observations.push(observation);
        },
      },
    );
    assert.equal(response.status, 200);
    assert.deepEqual(observations, [
      { type: "cooldown.wait.started", model: "model", profileIndex: 1, plannedWaitMs: 5000 },
      {
        type: "cooldown.wait.ended",
        model: "model",
        profileIndex: 1,
        plannedWaitMs: 5000,
        durationMs: 5000,
        outcome: "completed",
      },
    ]);
  });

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
      POLICY,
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
      POLICY,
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
          ...POLICY,
          upstreamHints: "prefer",
          minimumMs: 40_000,
          maximumMs: 50_000,
        })
      ).retryAfterMs,
      40_000,
    );
    assert.deepEqual(
      await modelGatewayRateLimit(response, 0, {
        ...POLICY,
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

  it("isolates cooldowns for distinct trusted identities in one workspace", async () => {
    const profiles = [
      authenticatedProfile(
        "PRIMARY",
        "https://workspace-a.example",
        "primary-token",
        "principal-a",
      ),
      authenticatedProfile(
        "SECONDARY",
        "https://workspace-a.example",
        "secondary-token",
        "principal-b",
      ),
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
    assert.deepEqual(calls, ["PRIMARY", "SECONDARY"]);
    calls.length = 0;
    await fallback.request("model-a", signal(), async (candidate) => {
      calls.push(candidate.profile!);
      return Response.json({ profile: candidate.profile });
    });
    assert.deepEqual(calls, ["SECONDARY"]);
  });

  it("rehosts and reauthenticates translated requests before canceling a 429 body", async () => {
    let rateLimitedResponse: Response | undefined;
    const requests: { readonly url: string; readonly authorization: string | null }[] = [];
    const attempts: Array<Pick<ProfileAttemptObservation, "profileIndex" | "status">> = [];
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

  it("moves to the next profile when a credential fails before any response", async () => {
    let now = 0;
    const fallback = new ProfileFallback([profile("PRIMARY"), profile("SECONDARY")], {
      now: () => now,
    });
    const sent: string[] = [];
    const send = async ({ profile: name }: ModelGatewayProfile) => {
      sent.push(name!);
      if (name === "PRIMARY") throw authError("refresh token is invalid");
      return Response.json({ ok: true });
    };

    const first = await fallback.requestAvailable("model", signal(), send);
    assert.equal(first.response?.status, 200);
    assert.equal(first.profileIndex, 1);

    // The failed profile is skipped while it cools, then tried again.
    await fallback.requestAvailable("model", signal(), send);
    now = 60_000;
    await fallback.requestAvailable("model", signal(), send);
    assert.deepEqual(sent, ["PRIMARY", "SECONDARY", "SECONDARY", "PRIMARY", "SECONDARY"]);
  });

  it("surfaces the credential failure when no profile can serve the request", async () => {
    const failure = authError("refresh token is invalid");
    const fallback = new ProfileFallback([profile("PRIMARY"), profile("SECONDARY")]);
    await assert.rejects(
      fallback.request("model", signal(), async () => {
        throw failure;
      }),
      (error) => error === failure,
    );
    // Both profiles are cooling after the failure, so a later request fails fast
    // with the same cause instead of renewing the dead credential again.
    await assert.rejects(
      fallback.request("model", signal(), async () => {
        throw new Error("must not retry a cooling profile");
      }),
      (error) => error === failure,
    );
  });

  it("treats a credential lock timeout as a profile failure", async () => {
    const fallback = new ProfileFallback([profile("PRIMARY"), profile("SECONDARY")]);
    const result = await fallback.requestAvailable("model", signal(), async ({ profile: name }) => {
      if (name === "PRIMARY") throw new DOMException("Timed out waiting for lock", "TimeoutError");
      return Response.json({ ok: true });
    });
    assert.equal(result.profileIndex, 1);
  });

  it("does not retry request errors or aborted attempts on another profile", async () => {
    const fallback = new ProfileFallback([profile("PRIMARY"), profile("SECONDARY")]);
    const invalid = new TypeError("invalid request body");
    const sent: string[] = [];
    await assert.rejects(
      fallback.requestAvailable("model", signal(), async ({ profile: name }) => {
        sent.push(name!);
        throw invalid;
      }),
      (error) => error === invalid,
    );

    const controller = new AbortController();
    await assert.rejects(
      fallback.requestAvailable("model", controller.signal, async ({ profile: name }) => {
        sent.push(name!);
        controller.abort(new Error("client went away"));
        throw authError("aborted while waiting");
      }),
      /aborted while waiting/,
    );
    assert.deepEqual(sent, ["PRIMARY", "PRIMARY"]);
  });

  it("recognizes profile failures through wrapped causes", () => {
    const refused = Object.assign(new Error("connect failed"), { code: "ECONNREFUSED" });
    assert.equal(isProfileUnavailableError(new Error("fetch failed", { cause: refused })), true);
    assert.equal(isProfileUnavailableError(authError("no token")), true);
    assert.equal(isProfileUnavailableError(new Error("bad request")), false);
    assert.equal(isProfileUnavailableError("not an error"), false);
  });
});

/** Same name as `@dbx-tools/auth`'s internal `AuthError`, which is not exported. */
function authError(message: string): Error {
  return Object.assign(new Error(message), { name: "AuthError" });
}

function profile(
  name: string,
  workspace = `https://${name.toLowerCase()}.example`,
): ModelGatewayProfile {
  return authenticatedProfile(name, workspace, `${name}-token`);
}

function authenticatedProfile(
  name: string,
  workspace: string,
  token: string,
  identity = "test-principal",
): ModelGatewayProfile {
  return {
    profile: name,
    workspace,
    identity,
    client: {
      getHost: async () => workspace,
      authenticate: async (headers: Headers) => {
        headers.set("authorization", `Bearer ${token}`);
      },
    },
  };
}

function signal(): AbortSignal {
  return new AbortController().signal;
}
