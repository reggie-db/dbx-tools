import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  ModelGatewayOptionsSchema,
  parseRateLimitFallbackModels,
  MODEL_GATEWAY_DEFAULTS,
  resolveModelGatewayCliOptions,
  resolveModelGatewayOptions,
} from "../src/options.ts";

describe("model-gateway options", () => {
  it("owns shared server defaults", () => {
    assert.deepEqual(MODEL_GATEWAY_DEFAULTS, {
      smartRouter: "auto",
      smartRouterContextTokenBudget: 4096,
      smartRouterTimeoutMs: 10000,
      smartRouterProbeRefreshIntervalMs: 3600000,
      smartRouterProbeTtlMs: 300000,
      smartRouterRouteTtlSeconds: 21600,
      preferSystemModels: false,
      events: false,
      rateLimitFallbackRules: {
        flow: { fallbackProfiles: true, fallbackModels: true, skipCooling: true },
        cooldown: {
          defaultMs: 15000,
          workspaceTokenMs: 60000,
          minimumMs: 0,
          maximumMs: 3600000,
          upstreamHints: "prefer",
        },
        profiles: {},
        models: {},
        targets: [],
      },
      listen: { scheme: "tcp", host: "0.0.0.0", port: 4000 },
      allowLoopback: true,
      bodyLimit: "100mb",
    });
    assert.deepEqual(resolveModelGatewayOptions(), MODEL_GATEWAY_DEFAULTS);
  });

  it("coerces CLI strings and normalizes loopback hosts", () => {
    assert.deepEqual(
      resolveModelGatewayCliOptions({
        listen: " LOCALHOST:4400 ",
        profile: [" PROFILE ", " FALLBACK "],
      }),
      {
        smartRouter: "auto",
        smartRouterContextTokenBudget: 4096,
        smartRouterTimeoutMs: 10000,
        smartRouterProbeRefreshIntervalMs: 3600000,
        smartRouterProbeTtlMs: 300000,
        smartRouterRouteTtlSeconds: 21600,
        preferSystemModels: false,
        events: false,
        listen: { scheme: "tcp", host: "localhost", port: 4400 },
        allowLoopback: true,
        profile: ["PROFILE", "FALLBACK"],
        bodyLimit: "100mb",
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

  it("shares mutually exclusive model and model-class selectors", () => {
    assert.equal(resolveModelGatewayOptions({ model: "gpt" }).model, "gpt");
    assert.equal(
      resolveModelGatewayOptions({ modelClass: "chat-balanced" }).modelClass,
      "chat-balanced",
    );
    assert.throws(
      () => resolveModelGatewayOptions({ model: "gpt", modelClass: "chat-balanced" }),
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
      resolveModelGatewayOptions({ rateLimitFallbackModel: declarations }).rateLimitFallbackModel,
      declarations,
    );
    assert.deepEqual(
      resolveModelGatewayCliOptions({ rateLimitFallbackModel: declarations })
        .rateLimitFallbackModel,
      declarations,
    );
    assert.deepEqual(parseRateLimitFallbackModels(declarations)[0], {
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
      assert.throws(() => resolveModelGatewayOptions({ rateLimitFallbackModel: [invalid] }));
    }
    assert.throws(() =>
      resolveModelGatewayCliOptions({ rateLimitFallbackModel: ["A:gpt6,gpt5", "a:gpt5,gpt4"] }),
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
      resolveModelGatewayCliOptions({ rateLimitFallbackModel: declarations })
        .rateLimitFallbackModel,
      declarations,
    );
    assert.deepEqual(
      parseRateLimitFallbackModels(declarations).map((chain) => chain.name),
      ["databricks/gpt-sol", "openai/gpt-sol", "custom/team/gpt-sol"],
    );
    for (const conflicting of ["gpt-sol", "dbx/gpt-sol", "DATABRICKS/GPT-SOL"]) {
      assert.throws(
        () => parseRateLimitFallbackModels([declarations[0]!, `${conflicting}:gpt5,gpt4`]),
        /Duplicate virtual model name/,
      );
    }
  });

  it("owns programmatic fallback rules without adding a CLI object option", () => {
    const rules = resolveModelGatewayOptions({
      rateLimitFallbackRules: {
        flow: { fallbackProfiles: false, fallbackModels: true, skipCooling: false },
        cooldown: { defaultMs: 5_000, maximumMs: 120_000 },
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
    }).rateLimitFallbackRules;
    assert.deepEqual(rules.flow, {
      fallbackProfiles: false,
      fallbackModels: true,
      skipCooling: false,
    });
    assert.equal(rules.cooldown.defaultMs, 5_000);
    assert.equal(rules.cooldown.workspaceTokenMs, 60_000);
    assert.equal(rules.profiles.SECONDARY?.defaultMs, 10_000);
    assert.equal(rules.models["gpt-6-sol"]?.workspaceTokenMs, 90_000);
    assert.equal(rules.targets[0]?.cooldown.upstreamHints, "ignore");
    assert.equal(Object.hasOwn(resolveModelGatewayCliOptions({}), "rateLimitFallbackRules"), false);
    assert.throws(() =>
      resolveModelGatewayOptions({
        rateLimitFallbackRules: {
          cooldown: { minimumMs: 20_000, maximumMs: 10_000 },
        },
      }),
    );
  });

  it("supports auto, required, and disabled Smart Router modes", () => {
    assert.equal(resolveModelGatewayOptions().smartRouter, "auto");
    assert.equal(resolveModelGatewayOptions({ smartRouter: "true" }).smartRouter, "true");
    assert.equal(resolveModelGatewayOptions({ smartRouter: "false" }).smartRouter, "false");
    assert.throws(() => ModelGatewayOptionsSchema.parse({ smartRouter: true }));
  });

  it("allows public listener hosts and requires auth when loopback bypass is disabled", () => {
    assert.equal(resolveModelGatewayOptions({ listen: "0.0.0.0:4000" }).listen.host, "0.0.0.0");
    assert.throws(
      () => resolveModelGatewayOptions({ allowLoopback: false }),
      /bearer token is required/i,
    );
    assert.equal(
      resolveModelGatewayOptions({ allowLoopback: false, bearerToken: "secret" }).allowLoopback,
      false,
    );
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
