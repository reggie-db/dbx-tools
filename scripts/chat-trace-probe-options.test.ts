/** Coverage for request-context parsing used by the chat trace probe. */
import assert from "node:assert/strict";
import { describe, it } from "bun:test";
import { parseRequestContext } from "./chat-trace-probe-options.ts";

describe("chat trace probe request context", () => {
  it("preserves compatibility when no request context is supplied", () => {
    assert.equal(parseRequestContext([]), undefined);
  });

  it("parses one JSON object", () => {
    assert.deepEqual(parseRequestContext(['{"page":"unknown","route":"/"}']), {
      page: "unknown",
      route: "/",
    });
  });

  it("merges repeated objects in command-line order", () => {
    assert.deepEqual(
      parseRequestContext(['{"page":"unknown","nested":{"one":1}}', '{"route":"/","page":"estate"}']),
      {
        page: "estate",
        route: "/",
        nested: { one: 1 },
      },
    );
  });

  it("rejects malformed JSON", () => {
    assert.throws(() => parseRequestContext(["{"]), /--request-context must be valid JSON/);
  });

  it("rejects non-object JSON", () => {
    for (const value of ["null", "[]", '"text"', "1", "true"]) {
      assert.throws(
        () => parseRequestContext([value]),
        /--request-context must be a JSON object/,
      );
    }
  });
});
