import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { requestHeaders } from "../src/http.ts";

describe("requestHeaders", () => {
  it("copies scalar and repeated Node request headers", () => {
    const headers = requestHeaders({
      headers: {
        accept: "application/json",
        "x-forwarded-for": ["192.0.2.1", "192.0.2.2"],
        "x-omitted": undefined,
      },
    });

    assert.equal(headers.get("accept"), "application/json");
    assert.equal(headers.get("x-forwarded-for"), "192.0.2.1, 192.0.2.2");
    assert.equal(headers.has("x-omitted"), false);
  });
});
