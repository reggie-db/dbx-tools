import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";

import { sha256Hex } from "../src/digest.ts";

describe("sha256Hex", () => {
  it("returns the lowercase hex SHA-256 of the UTF-8 bytes", async () => {
    assert.equal(
      await sha256Hex("abc"),
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
    for (const value of ["", "session é 会话", " padded "]) {
      assert.equal(
        await sha256Hex(value),
        createHash("sha256").update(value, "utf8").digest("hex"),
      );
    }
  });
});
