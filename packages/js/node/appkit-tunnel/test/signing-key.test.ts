import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import { CacheManager } from "@databricks/appkit";
import { KEY_TTL_SECONDS } from "@dbx-tools/tunnel";
import { resetSigningKey, signingKey } from "../src/signing-key.ts";

describe("cache-backed Better Auth secret", () => {
  before(async () => {
    await CacheManager.getInstance();
    delete process.env.TUNNEL_AUTH_JWT_SECRET;
    delete process.env.AUTH_JWT_SECRET;
    resetSigningKey();
  });

  it("survives a process restart through AppKit cache", async () => {
    const first = (await signingKey()).key;
    resetSigningKey();
    const second = (await signingKey()).key;
    assert.deepEqual(first, second);
    assert.equal(KEY_TTL_SECONDS, 30 * 24 * 60 * 60);
  });
});
