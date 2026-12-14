import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { requestAuthority, requestHeaders } from "../src/http.ts";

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

describe("requestAuthority", () => {
  it("uses the direct host without a complete forwarded identity", () => {
    assert.equal(
      requestAuthority({
        headers: {
          host: "Internal.Example:8080",
          "x-forwarded-host": "public.example",
        },
      }),
      "internal.example:8080",
    );
    assert.equal(
      requestAuthority({
        headers: {
          host: "internal.example",
          "x-forwarded-host": "public.example",
          "x-forwarded-access-token": "token",
        },
      }),
      "internal.example",
    );
  });

  it("uses authenticated Databricks forwarded authority", () => {
    assert.equal(
      requestAuthority({
        headers: {
          host: "internal.example",
          "x-forwarded-host": "Public.Example, proxy.internal",
          "x-forwarded-access-token": "token",
          "x-forwarded-user": "user-1",
        },
      }),
      "public.example",
    );
  });

  it("rejects malformed authority values", () => {
    assert.equal(requestAuthority({ headers: { host: "example.com/path" } }), undefined);
    assert.equal(
      requestAuthority({
        headers: {
          host: "internal.example",
          "x-forwarded-host": "https://public.example",
          "x-forwarded-access-token": "token",
          "x-forwarded-user": "user-1",
        },
      }),
      undefined,
    );
  });
});
