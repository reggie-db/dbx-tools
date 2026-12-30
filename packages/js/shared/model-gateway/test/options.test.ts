import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FallbackChainsSchema,
  ModelGatewayOptionsSchema,
  MODEL_GATEWAY_DEFAULTS,
  resolveModelGatewayCliOptions,
  resolveModelGatewayOptions,
} from "../src/options.ts";

const RUNTIME_DEFAULTS = {
  smartRouter: "auto",
  smartRouterName: "stable",
  smartRouterTimeoutMs: 10_000,
  smartRouterRetries: 2,
  smartRouterRetryAfterMaxMs: 60_000,
  smartRouterMinAttemptMs: 5_000,
  smartRouterMaxRouteOptions: 128,
  smartRouterInstructionMaxChars: 8_192,
  smartRouterContextTokenBudget: 4_096,
  smartRouterAcceptEffort: false,
  smartRouterFailOpen: true,
  smartRouterPinTtlMs: 7_200_000,
  aiDecide: "auto",
  aiDecideAffinity: "session",
  aiDecideTimeoutMs: 10_000,
  aiDecideMaxCandidates: 24,
  aiDecideMaxDecisions: 2,
  aiDecideFailOpen: true,
  aiDecideProbabilityMargin: 0.1,
  aiDecideConfidenceThreshold: 0.6,
  aiDecideSessionTtlMs: 7_200_000,
  aiDecideDecisionTtlMs: 86_400_000,
  aiDecideDecisionsPerSession: 50,
  routerProbeTtlMs: 300_000,
  routerProbeRefreshMs: 3_600_000,
  routerProbeNegativeTtlMs: 30_000,
  retryMax: 3,
  retryBudgetMs: 30_000,
  retrySameModelWaitMs: 15_000,
  retrySameModelWaits: 2,
  retryPoolWaits: 1,
  retryBackoffMs: 1_000,
  retryBackoffMaxMs: 5_000,
  failureCooldownMs: 60_000,
  profileFailureCooldownMs: 30_000,
  failoverProfiles: true,
  failoverModels: true,
  skipCooling: true,
  rateLimitCooldownMs: 15_000,
  rateLimitWorkspaceTokenCooldownMs: 60_000,
  rateLimitMinCooldownMs: 0,
  rateLimitMaxCooldownMs: 3_600_000,
  rateLimitUpstreamHints: "prefer",
  preferSystemModels: false,
  events: false,
  listen: { scheme: "tcp", host: "0.0.0.0", port: 4000 },
  allowLoopback: false,
  bodyLimit: "100mb",
} as const;

describe("model-gateway options", () => {
  it("owns shared server defaults", () => {
    assert.deepEqual(MODEL_GATEWAY_DEFAULTS, {
      ...RUNTIME_DEFAULTS,
      rateLimitOverrides: { profiles: {}, models: {}, targets: [] },
    });
    assert.deepEqual(resolveModelGatewayOptions(), MODEL_GATEWAY_DEFAULTS);
  });

  it("coerces CLI strings and normalizes loopback hosts", () => {
    assert.deepEqual(
      resolveModelGatewayCliOptions({
        listen: " LOCALHOST:4400 ",
        profile: [" PROFILE ", " FALLBACK "],
        retryMax: "4",
      }),
      {
        ...RUNTIME_DEFAULTS,
        retryMax: 4,
        listen: { scheme: "tcp", host: "localhost", port: 4400 },
        profile: ["PROFILE", "FALLBACK"],
        runtimeInfo: false,
      },
    );
  });

  it("normalizes one or many ordered profiles", () => {
    assert.deepEqual(resolveModelGatewayOptions({ profile: "PRIMARY" }).profile, ["PRIMARY"]);
    assert.deepEqual(resolveModelGatewayOptions({ profile: ["PRIMARY", "SECONDARY"] }).profile, [
      "PRIMARY",
      "SECONDARY",
    ]);
  });

  it("allows ephemeral embedded ports but rejects them for the CLI", () => {
    assert.equal(resolveModelGatewayOptions({ listen: 0 }).listen.port, 0);
    assert.throws(() => resolveModelGatewayCliOptions({ listen: 0 }), /Port must be an integer/);
  });

  it("shares mutually exclusive model and catalog-tier selectors", () => {
    assert.equal(resolveModelGatewayOptions({ model: "gpt" }).model, "gpt");
    assert.equal(resolveModelGatewayOptions({ modelTier: "advanced" }).modelTier, "advanced");
    assert.throws(
      () => resolveModelGatewayOptions({ model: "gpt", modelTier: "advanced" }),
      /mutually exclusive/,
    );
  });

  it("defaults system-model preference off and allows explicit opt-in", () => {
    assert.equal(resolveModelGatewayOptions().preferSystemModels, false);
    assert.equal(resolveModelGatewayOptions({ preferSystemModels: true }).preferSystemModels, true);
  });

  it("parses named repeated model chains and rejects malformed declarations", () => {
    const declarations = ["code:gpt-6.1,gpt6,gpt5.6", "quick:gpt6,gpt5.6"];
    assert.deepEqual(
      resolveModelGatewayOptions({ fallbackChain: declarations }).fallbackChain,
      declarations,
    );
    assert.deepEqual(
      resolveModelGatewayCliOptions({ fallbackChain: declarations }).fallbackChain,
      declarations,
    );
    assert.deepEqual(FallbackChainsSchema.parse(declarations)[0], {
      name: "code",
      members: ["gpt-6.1", "gpt6", "gpt5.6"],
    });
    for (const invalid of [
      "missing",
      "empty:gpt6",
      "name:gpt6,",
      "/missing-provider:gpt6,gpt5.6",
      "provider/:gpt6,gpt5.6",
      "provider//name:gpt6,gpt5.6",
      "bad name:gpt6,gpt5.6",
      "same:gpt6,gpt6",
    ]) {
      assert.throws(() => resolveModelGatewayOptions({ fallbackChain: [invalid] }));
    }
    assert.throws(() =>
      resolveModelGatewayCliOptions({ fallbackChain: ["A:gpt6,gpt5", "a:gpt5,gpt4"] }),
    );
    assert.equal(resolveModelGatewayOptions({ events: true }).events, true);
  });

  it("accepts provider-qualified chain names without merging distinct providers", () => {
    const declarations = [
      "databricks/gpt-sol:gpt6,gpt5",
      "openai/gpt-sol:gpt6,gpt5",
      "custom/team/gpt-sol:gpt6,gpt5",
    ];
    assert.deepEqual(
      resolveModelGatewayCliOptions({ fallbackChain: declarations }).fallbackChain,
      declarations,
    );
    assert.deepEqual(
      FallbackChainsSchema.parse(declarations).map((chain) => chain.name),
      ["databricks/gpt-sol", "openai/gpt-sol", "custom/team/gpt-sol"],
    );
    for (const conflicting of ["gpt-sol", "dbx/gpt-sol", "DATABRICKS/GPT-SOL"]) {
      assert.throws(
        () => FallbackChainsSchema.parse([declarations[0]!, `${conflicting}:gpt5,gpt4`]),
        /Duplicate virtual model name/,
      );
    }
  });

  it("keeps dynamic cooldown overrides programmatic and the defaults flat", () => {
    const options = resolveModelGatewayOptions({
      failoverProfiles: false,
      skipCooling: false,
      rateLimitCooldownMs: 5_000,
      rateLimitMaxCooldownMs: 120_000,
      rateLimitOverrides: {
        profiles: { SECONDARY: { defaultMs: 10_000 } },
        models: { "gpt-6-sol": { workspaceTokenMs: 90_000 } },
        targets: [
          {
            model: "gpt-5.6-sol",
            profile: "SECONDARY",
            cooldown: { upstreamHints: "ignore", defaultMs: 30_000 },
          },
        ],
      },
    });
    assert.equal(options.failoverProfiles, false);
    assert.equal(options.failoverModels, true);
    assert.equal(options.rateLimitCooldownMs, 5_000);
    assert.equal(options.rateLimitWorkspaceTokenCooldownMs, 60_000);
    assert.equal(options.rateLimitOverrides.profiles.SECONDARY?.defaultMs, 10_000);
    assert.equal(options.rateLimitOverrides.models["gpt-6-sol"]?.workspaceTokenMs, 90_000);
    assert.equal(options.rateLimitOverrides.targets[0]?.cooldown.upstreamHints, "ignore");
    assert.equal(Object.hasOwn(resolveModelGatewayCliOptions({}), "rateLimitOverrides"), false);
    assert.throws(() =>
      resolveModelGatewayOptions({
        rateLimitOverrides: { profiles: { A: { minimumMs: 20_000, maximumMs: 10_000 } } },
      }),
    );
  });

  it("supports auto, required, and disabled router modes", () => {
    for (const router of ["smartRouter", "aiDecide"] as const) {
      assert.equal(resolveModelGatewayOptions()[router], "auto");
      assert.equal(resolveModelGatewayOptions({ [router]: "true" })[router], "true");
      assert.equal(resolveModelGatewayOptions({ [router]: "false" })[router], "false");
      assert.throws(() => ModelGatewayOptionsSchema.parse({ [router]: true }));
    }
  });

  it("allows public listener hosts and keeps loopback bypass opt-in", () => {
    assert.equal(resolveModelGatewayOptions({ listen: "0.0.0.0:4000" }).listen.host, "0.0.0.0");
    assert.equal(resolveModelGatewayOptions({ bearerToken: "secret" }).allowLoopback, false);
    assert.equal(resolveModelGatewayOptions({ allowLoopback: true }).allowLoopback, true);
  });

  it("supports a CLI bearer-token file but rejects two token sources", () => {
    assert.equal(
      resolveModelGatewayCliOptions({ bearerTokenFile: "/tmp/model-gateway.token" })
        .bearerTokenFile,
      "/tmp/model-gateway.token",
    );
    assert.throws(
      () =>
        resolveModelGatewayCliOptions({
          bearerToken: "secret",
          bearerTokenFile: "/tmp/model-gateway.token",
        }),
      /mutually exclusive/i,
    );
  });
});
