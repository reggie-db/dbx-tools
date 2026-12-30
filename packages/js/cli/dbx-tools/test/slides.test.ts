import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { buildProgram } from "../src/slides/cli.ts";

describe("slides CLI", () => {
  it("passes the request, repeated files and exports to the builder", async () => {
    const calls: unknown[] = [];
    const result = { root: "/tmp/deck", decks: [], reply: "done" };
    await buildProgram("dbx slides", {
      async buildDeck(request, options, callbacks) {
        calls.push({ request, options });
        callbacks?.onProgress?.("working");
        return result;
      },
      writeProgress: (value) => calls.push(value),
      writeResult: (value) => calls.push(value),
    }).parseAsync(
      [
        "A five slide plan for Acme",
        "--profile",
        "TEST",
        "--file",
        "plan.md",
        "--file",
        "logo.png",
        "--export",
        "pptx",
        "--slides-url",
        "http://127.0.0.1:4881",
      ],
      { from: "user" },
    );

    assert.deepEqual(calls, [
      {
        request: "A five slide plan for Acme",
        options: {
          profile: "TEST",
          file: ["plan.md", "logo.png"],
          export: ["pptx"],
          slidesUrl: "http://127.0.0.1:4881",
        },
      },
      "working",
      result,
    ]);
  });
});
