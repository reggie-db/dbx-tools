import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { relaxGeminiRefLoops, sanitizeGeminiResponsesTools } from "../src/serving-wire.ts";

/** A message filter whose and/or/not branches loop through required fields. */
function filterSchema(): Record<string, unknown> {
  return {
    type: "object",
    properties: { filter: { $ref: "#/$defs/__schema0" }, limit: { type: "integer" } },
    required: ["limit"],
    $defs: {
      __schema0: {
        anyOf: [
          {
            type: "object",
            properties: {
              field: { type: "string" },
              equals: { type: "array", items: { type: "string" }, minItems: 1 },
            },
            required: ["field", "equals"],
          },
          {
            type: "object",
            properties: {
              and: { type: "array", items: { $ref: "#/$defs/__schema0" }, minItems: 1 },
            },
            required: ["and"],
          },
          { type: "object", properties: { not: { $ref: "#/$defs/__schema0" } }, required: ["not"] },
        ],
      },
    },
  };
}

describe("Gemini recursive schema relaxation", () => {
  it("relaxes only the required fields and array minimums that loop", () => {
    const schema = filterSchema();
    assert.equal(relaxGeminiRefLoops(schema), true);
    const branches = (schema.$defs as { __schema0: { anyOf: Array<Record<string, any>> } })
      .__schema0.anyOf;
    assert.deepEqual(branches[0]!.required, ["field", "equals"]);
    assert.equal(branches[0]!.properties.equals.minItems, 1);
    assert.equal(branches[1]!.required, undefined);
    assert.equal(branches[1]!.properties.and.minItems, undefined);
    assert.equal(branches[2]!.required, undefined);
    assert.deepEqual(schema.required, ["limit"]);
    assert.equal(relaxGeminiRefLoops(schema), false);
  });

  it("leaves schemas without recursion unchanged", () => {
    const schema = {
      type: "object",
      properties: { item: { $ref: "#/$defs/item" } },
      required: ["item"],
      $defs: {
        item: { type: "object", properties: { name: { type: "string" } }, required: ["name"] },
      },
    };
    const before = structuredClone(schema);
    assert.equal(relaxGeminiRefLoops(schema), false);
    assert.deepEqual(schema, before);
  });

  it("sanitizes top-level functions and namespace members in a Responses body without mutating it", () => {
    const body = {
      tools: [
        { type: "function", name: "search", parameters: filterSchema() },
        {
          type: "namespace",
          name: "mcp__x",
          tools: [{ type: "function", name: "search", parameters: filterSchema() }],
        },
      ],
    };
    const before = structuredClone(body);
    const sanitized = sanitizeGeminiResponsesTools(body);
    assert.deepEqual(body, before);
    assert.notEqual(sanitized, body);
    assert.doesNotMatch(JSON.stringify(sanitized), /"required":\["and"\]|"required":\["not"\]/);
    const plain = {
      tools: [{ type: "function", name: "ls", parameters: { type: "object", properties: {} } }],
    };
    assert.equal(sanitizeGeminiResponsesTools(plain), plain);
  });
});
