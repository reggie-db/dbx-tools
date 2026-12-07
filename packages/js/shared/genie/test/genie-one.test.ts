import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  GenieOneEventSchema,
  GenieOneRequestSchema,
  GenieOneResponseSchema,
} from "../src/genie-one.ts";

describe("Genie One contracts", () => {
  it("accepts only supported text requests and validates UTF-8 size without trimming input", () => {
    const request = {
      input: "  Revenue?  ",
      conversation_id: "conv_1",
      warehouse_id: "warehouse-1",
      user_timezone: "America/New_York",
    };
    assert.deepEqual(GenieOneRequestSchema.parse(request), request);
    assert.ok(GenieOneRequestSchema.safeParse({ input: "a".repeat(25_000) }).success);
    for (const invalid of [
      { input: " " },
      { input: "é".repeat(12_501) },
      { input: "Question", enable_viz: true },
      { input: "Question", conversation_id: "../other" },
      { input: "Question", conversation_id: "a".repeat(129) },
      { input: "Question", user_timezone: "not/a-zone" },
      { input: [{ role: "user", content: "Question" }] },
    ]) {
      assert.equal(GenieOneRequestSchema.safeParse(invalid).success, false);
    }
  });

  it("retains citation numbers, message phases, and additive output fields", () => {
    const response = {
      id: "response-1",
      conversation_id: "conversation-1",
      status: "completed",
      output: [
        {
          type: "message",
          role: "assistant",
          phase: "final_answer",
          content: [
            {
              type: "output_text",
              text: "Revenue rose [3].",
              annotations: [
                {
                  type: "asset",
                  title: "Revenue",
                  asset_type: "TABLE",
                  identifier: "catalog.schema.revenue",
                  index: 3,
                  extra: "kept",
                },
              ],
            },
          ],
          extra: { kept: true },
        },
      ],
      extra: true,
    };
    assert.deepEqual(GenieOneResponseSchema.parse(response), response);
    assert.equal(
      GenieOneResponseSchema.safeParse({ ...response, status: "cancelled" }).success,
      false,
    );
    assert.equal(
      GenieOneResponseSchema.safeParse({ ...response, conversation_id: undefined }).success,
      false,
    );
    assert.ok(
      GenieOneEventSchema.safeParse({
        type: "response.incomplete",
        response: { ...response, status: "incomplete" },
      }).success,
    );
    assert.equal(
      GenieOneEventSchema.safeParse({
        type: "response.output_item.updated",
        output_index: -1,
        item: response.output[0],
      }).success,
      false,
    );
  });
});
