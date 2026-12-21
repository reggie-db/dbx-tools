import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { z } from "zod";
import { createRuntimeCodeMode } from "../src/runtime.ts";

describe("runtime Code Mode boundary", () => {
  it("does not statically import Mastra", async () => {
    const source = await readFile(new URL("../src/runtime.ts", import.meta.url), "utf8");
    assert.equal(source.includes('from "@mastra/'), false);
    assert.equal(source.includes("from '@mastra/"), false);
  });

  it("builds a budgeted Code Mode without a transport", async () => {
    const mode = (await createRuntimeCodeMode(
      {
        echo: {
          id: "echo",
          description: "Echo text",
          inputSchema: z.object({ text: z.string() }),
          execute: async ({ text }: { text: string }) => text,
        },
      },
      undefined,
      { instructionBudget: 8_000 },
    )) as {
      included: readonly string[];
      instructions: string;
      tool: { execute: (...args: unknown[]) => unknown };
    };
    assert.ok(mode);
    assert.deepEqual(mode.included, ["echo"]);
    assert.match(mode.instructions, /echo/);
    assert.equal(typeof mode.tool.execute, "function");
  });
});
