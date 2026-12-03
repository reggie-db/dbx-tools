import assert from "node:assert/strict";
import { it } from "node:test";

import { indentBlock } from "../src/templates.ts";

it("dedents and indents embedded source without padding blank lines", () => {
  assert.equal(indentBlock(2, "\n    first\n\n      second\n"), "  first\n\n    second");
});
