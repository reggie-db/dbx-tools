import { describe, expect, it } from "bun:test";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { deckCompletion } from "../src/_deck-completion.ts";

const tools = (rule?: string) => ({
  slides_deck_validate: createTool({
    id: "slides_deck_validate",
    description: "Validate.",
    inputSchema: z.object({ targetDeck: z.string() }),
    execute: async () => ({ ok: true, issues: [] }),
  }),
  slides_deck_lint: createTool({
    id: "slides_deck_lint",
    description: "Lint.",
    inputSchema: z.object({ slideIds: z.string(), targetDeck: z.string() }),
    execute: async () => ({ items: rule ? [{ rule, severity: 1, slideId: "close" }] : [] }),
  }),
});

async function check(reply: string, rule?: string) {
  const [scorer] = deckCompletion(async () => tools(rule))!.scorers!;
  return scorer!.run({ input: {}, output: reply, requestContext: {} });
}

describe("deck completion check", () => {
  it("passes a named deck with only advisory findings", async () => {
    for (const line of ["Deck ID: q4-review", "**Deck ID:** `q4-review`"]) {
      expect((await check(line, "layout/freeform")).score).toBe(1);
    }
  });

  it("keeps the agent working on a blank slide and says where", async () => {
    const result = await check("Deck ID: q4-review", "copy/empty-placeholder");
    expect(result.score).toBe(0);
    expect(result.reason).toContain("copy/empty-placeholder on slide close");
  });

  it("asks for the deck id when the reply names no deck", async () => {
    const result = await check("All done.");
    expect(result.score).toBe(0);
    expect(result.reason).toContain("Deck ID: <id>");
  });
});
