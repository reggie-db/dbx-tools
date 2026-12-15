import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { getAccessTokenPayload } from "../index.ts";

describe("getAccessTokenPayload", () => {
  it("parses JWT payload claims from bearer input", () => {
    const payload = { sub: "alice", scope: "genie all-apis", email: "alice@example.com" };
    const token = [
      "header",
      Buffer.from(JSON.stringify(payload)).toString("base64url"),
      "signature",
    ].join(".");

    assert.deepEqual(getAccessTokenPayload(`Bearer ${token}`), payload);
  });

  it("merges repeated header values left to right without overwriting earlier claims", () => {
    const first = Buffer.from(JSON.stringify({ sub: "alice", scope: "genie" })).toString(
      "base64url",
    );
    const second = Buffer.from(JSON.stringify({ scope: "all-apis", tid: "tenant-1" })).toString(
      "base64url",
    );

    assert.deepEqual(
      getAccessTokenPayload({
        "x-forwarded-access-token": [
          `Bearer header.${first}.sig`,
          `Bearer header.${second}.sig`,
        ],
      }),
      {
        sub: "alice",
        scope: "genie",
        tid: "tenant-1",
      },
    );
  });
});
