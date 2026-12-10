import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { optionFields } from "@dbx-tools/shared-core";
import { z } from "zod";
import {
  GENERATOR_CONFIG_SCHEMA,
  GeneratorConfigSchema,
  resolveGeneratorConfig,
} from "../src/config.ts";
import { GeneratorPlugin } from "../src/plugin.ts";

describe("generator config", () => {
  it("requires explicit font embedding opt-in", () => {
    assert.equal(resolveGeneratorConfig().embedFonts, false);
    assert.equal(resolveGeneratorConfig({ embedFonts: true }).embedFonts, true);
  });

  it("applies schema defaults and rejects out-of-range values", () => {
    const resolved = resolveGeneratorConfig({ model: "  ", catalog: " main " });
    assert.equal(resolved.model, undefined);
    assert.equal(resolved.catalog, "main");
    assert.equal(resolved.maxSources, 4);
    assert.equal(resolved.sourceMaxLength, 8_000);
    assert.equal(resolved.timeoutMs, 240_000);
    assert.throws(() => resolveGeneratorConfig({ maxSources: 9 }), /Invalid maxSources/);
  });

  it("keeps the AppKit manifest config in parity with the owning schema", () => {
    assert.deepEqual(GeneratorPlugin.manifest.config?.schema, GENERATOR_CONFIG_SCHEMA);
    const generated = z.toJSONSchema(GeneratorConfigSchema, { io: "input" }).properties ?? {};
    const published: Record<string, Record<string, unknown>> = GENERATOR_CONFIG_SCHEMA.properties;
    assert.deepEqual(Object.keys(published).sort(), Object.keys(generated).sort());
    for (const field of optionFields(GeneratorConfigSchema)) {
      const json = generated[field.key] as Record<string, unknown>;
      const entry = published[field.key]!;
      assert.equal(entry.type, json.type, field.key);
      assert.deepEqual(entry.default, json.default, field.key);
      assert.equal(
        entry.maximum,
        json.maximum === Number.MAX_SAFE_INTEGER ? undefined : json.maximum,
        field.key,
      );
      assert.equal(entry.minimum, json.exclusiveMinimum === 0 ? 1 : json.minimum, field.key);
      assert.equal(entry.minLength, json.minLength, field.key);
      assert.match(String(entry.description), new RegExp(`Env: ${field.envName}\\.$`), field.key);
    }
  });
});
