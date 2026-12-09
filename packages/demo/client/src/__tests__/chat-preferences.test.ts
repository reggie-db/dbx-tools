import assert from "node:assert/strict";
import { it } from "node:test";
import { parseActivityPresentation } from "../chat-preferences.tsx";

void it("falls back to compact for obsolete activity preferences", () => {
  assert.equal(parseActivityPresentation("compact"), "compact");
  assert.equal(parseActivityPresentation("expanded"), "expanded");
  for (const value of ["separate", "", "unknown"]) {
    assert.equal(parseActivityPresentation(value), "compact");
  }
});
