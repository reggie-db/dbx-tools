import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ConfigurationError } from "@databricks/appkit";

import {
  AgentMaxStepsCheckIntervalSchema,
  AgentMaxStepsCheckSchema,
  GenieOneModeSchema,
  MASTRA_CONFIG_SCHEMA,
  MastraApiAccessSchema,
  MastraPluginOptionsSchema,
  type MastraPluginConfig,
} from "../src/config.ts";
import { normalizeGenieSpaces } from "../src/genie.ts";
import { invalidFields } from "../src/validation.ts";

describe("mastra config schema", () => {
  it("publishes JSON Schema generated from the owning Zod options", () => {
    assert.deepEqual(
      MASTRA_CONFIG_SCHEMA,
      MastraPluginOptionsSchema.toJSONSchema({ target: "draft-7", io: "input" }),
    );
    // Every published option must be a real plugin config field.
    const published: Array<keyof MastraPluginConfig> = Object.keys(
      MastraPluginOptionsSchema.shape,
    ) as Array<keyof typeof MastraPluginOptionsSchema.shape>;
    assert.ok(published.includes("apiAccess"));
    assert.equal(MastraApiAccessSchema.parse(undefined), "scoped");
    assert.equal(MastraApiAccessSchema.safeParse("admin").success, false);
  });

  it("describes every published property", () => {
    const properties = Object.entries(MASTRA_CONFIG_SCHEMA.properties ?? {});
    assert.ok(properties.length > 0);
    for (const [name, schema] of properties) {
      assert.equal(typeof schema, "object", `${name} must be a schema object`);
      const description = (schema as { description?: unknown }).description;
      assert.equal(typeof description, "string", `${name} must carry a description`);
      assert.ok((description as string).length > 0, `${name} description must be non-empty`);
    }
  });

  it("publishes default-on reasoning stream control", () => {
    assert.deepEqual(MASTRA_CONFIG_SCHEMA.properties?.sendReasoning, {
      type: "boolean",
      description:
        "Request and include model reasoning parts for supported models. Defaults to true.",
    });
  });

  it("defaults Genie One off and accepts only explicit boolean or auto modes", () => {
    assert.equal(GenieOneModeSchema.parse(undefined), false);
    assert.equal(
      (MASTRA_CONFIG_SCHEMA.properties?.genieOne as { default?: unknown }).default,
      false,
    );
    for (const mode of [false, true, "auto"]) assert.equal(GenieOneModeSchema.parse(mode), mode);
    for (const mode of [null, 0, "true", "false", "AUTO", {}]) {
      assert.equal(GenieOneModeSchema.safeParse(mode).success, false);
    }
  });

  it("defaults progress checks to auto with five additional steps", () => {
    assert.equal(AgentMaxStepsCheckSchema.parse(undefined), "auto");
    assert.equal(AgentMaxStepsCheckIntervalSchema.parse(undefined), 5);
    for (const mode of [false, true, "auto"]) {
      assert.equal(AgentMaxStepsCheckSchema.parse(mode), mode);
    }
    for (const mode of [null, 0, "true", "false", "AUTO", {}]) {
      assert.equal(AgentMaxStepsCheckSchema.safeParse(mode).success, false);
    }
    for (const interval of [0, -1, 1.5, NaN, Infinity, "5", null]) {
      assert.equal(AgentMaxStepsCheckIntervalSchema.safeParse(interval).success, false);
    }
    assert.equal(AgentMaxStepsCheckIntervalSchema.parse(3), 3);
    assert.equal(
      (MASTRA_CONFIG_SCHEMA.properties?.agentMaxStepsCheck as { default?: unknown }).default,
      "auto",
    );
    assert.equal(
      (MASTRA_CONFIG_SCHEMA.properties?.agentMaxStepsCheckInterval as { default?: unknown })
        .default,
      5,
    );
  });
});

describe("genie space normalization", () => {
  it("wraps bare space ids and passes objects through", () => {
    assert.deepEqual(normalizeGenieSpaces({ default: "01ef", sales: { spaceId: "02ef" } }), {
      default: { spaceId: "01ef" },
      sales: { spaceId: "02ef" },
    });
  });

  it("treats no config as no spaces", () => {
    assert.deepEqual(normalizeGenieSpaces(undefined), {});
    assert.deepEqual(normalizeGenieSpaces({}), {});
  });

  it("fails loudly on an alias with no space id", () => {
    for (const spaces of [
      { default: undefined },
      { default: "" },
      { sales: { spaceId: "" } },
    ] as Parameters<typeof normalizeGenieSpaces>[0][]) {
      assert.throws(() => normalizeGenieSpaces(spaces), ConfigurationError);
    }
  });

  it("names the env var only for the default alias", () => {
    assert.throws(() => normalizeGenieSpaces({ default: undefined }), /DATABRICKS_GENIE_SPACE_ID/);
    assert.throws(() => normalizeGenieSpaces({ sales: undefined }), /genieSpaces\.sales/);
  });
});

describe("request body validation", () => {
  it("reports distinct dot-joined field paths", () => {
    assert.deepEqual(
      invalidFields({
        issues: [{ path: ["traceId"] }, { path: ["value", 0] }, { path: ["traceId"] }],
      }),
      ["traceId", "value.0"],
    );
  });

  it("drops the root path, which names no field", () => {
    assert.deepEqual(invalidFields({ issues: [{ path: [] }] }), []);
  });
});
