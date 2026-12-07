import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { relativeTime, threadPreview } from "../src/support/thread-labels.ts";

describe("relativeTime", () => {
  it("renders compact deterministic activity dates", () => {
    const originalNow = Date.now;
    Date.now = () => Date.parse("2026-12-07T12:00:00.000Z");
    try {
      assert.equal(relativeTime("2026-12-07T11:59:30.000Z"), "now");
      assert.equal(relativeTime("2026-12-07T11:17:00.000Z"), "43m");
      assert.equal(relativeTime("2026-12-07T09:00:00.000Z"), "3h");
      assert.equal(relativeTime("2026-12-05T12:00:00.000Z"), "2d");
    } finally {
      Date.now = originalNow;
    }
  });

  it("uses the latest assistant text as plain selected-thread context", () => {
    assert.equal(
      threadPreview(
        [
          {
            id: "user",
            role: "user",
            parts: [{ type: "text", text: "Show sales" }],
          },
          {
            id: "assistant",
            role: "assistant",
            parts: [
              {
                type: "text",
                text: "Sales improved **across** [the latest period](https://example.com).",
              },
            ],
          },
        ],
        "Show sales",
      ),
      "Sales improved across the latest period.",
    );
  });

  it("does not repeat a user message as selected-thread context", () => {
    assert.equal(
      threadPreview([
        {
          id: "user",
          role: "user",
          parts: [{ type: "text", text: "Show sales" }],
        },
      ]),
      undefined,
    );
  });
});
