import { describe, expect, it } from "bun:test";
import { slidesDeckLink } from "@dbx-tools/shared-slides";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";
import { deckCompletion, type DeckReview, lastDeckId } from "../src/_deck-completion.ts";
import { deckBuilder } from "../src/deck-builder.ts";

const PIXEL =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

const tools = (rule?: string, slides = 1) => ({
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
  slides_deck_get_info: createTool({
    id: "slides_deck_get_info",
    description: "Info.",
    inputSchema: z.object({ targetDeck: z.string() }),
    execute: async () => ({
      sections: [{ slides: Array.from({ length: slides }, (_, n) => ({ id: `slide-${n + 1}` })) }],
    }),
  }),
  slides_deck_render: createTool({
    id: "slides_deck_render",
    description: "Render.",
    inputSchema: z.object({
      targetDeck: z.string(),
      slideIds: z.array(z.string()),
      themes: z.array(z.string()),
    }),
    execute: async ({ slideIds }) => ({ slideIds }),
    toModelOutput: (output: unknown) => ({
      type: "content" as const,
      value: (output as { slideIds: string[] }).slideIds.map(() => ({
        type: "image-data" as const,
        data: PIXEL,
        mediaType: "image/png",
      })),
    }),
  }),
});

const PROBLEM = { slideId: "slide-1", problem: "Dark text on red.", fix: "Make it white." };

/** A reviewer that reports `problems` every time and records what it was shown. */
function reviewer(problems: object[] | Error) {
  const prompts: string[] = [];
  const respond = (prompt: unknown) => {
    prompts.push(JSON.stringify(prompt));
    if (problems instanceof Error) throw problems;
    return JSON.stringify({ problems });
  };
  const usage = { inputTokens: 1, outputTokens: 1, totalTokens: 2 };
  const model = new MastraLanguageModelV2Mock({
    doGenerate: async ({ prompt }) => ({
      content: [{ type: "text", text: respond(prompt) }],
      finishReason: "stop",
      usage,
      warnings: [],
    }),
    doStream: async ({ prompt }) => {
      const text = respond(prompt);
      return {
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            controller.enqueue({ type: "text-start", id: "review" });
            controller.enqueue({ type: "text-delta", id: "review", delta: text });
            controller.enqueue({ type: "text-end", id: "review" });
            controller.enqueue({ type: "finish", finishReason: "stop", usage });
            controller.close();
          },
        }),
      };
    },
  });
  return { prompts, model };
}

const REVIEW: DeckReview = { models: ["reviewer"], rounds: 2 };

function checker(options: {
  rule?: string;
  slides?: number;
  problems?: object[] | Error;
  review?: DeckReview;
}) {
  const { prompts, model } = reviewer(options.problems ?? []);
  const { scorers } = deckCompletion(options.review)({
    tools: async () => tools(options.rule, options.slides),
    models: async () => [{ id: "reviewer", model, maxRetries: 0 }],
  });
  return {
    prompts,
    check: (output: string) =>
      scorers[0]!.run({ input: { originalTask: "A deck about coffee." }, output }),
  };
}

const DECK = `[Q4 review](${slidesDeckLink("q4-review")})`;

describe("deck completion check", () => {
  it("passes a named deck with only advisory findings", async () => {
    const { check } = checker({ rule: "layout/freeform" });
    for (const line of [DECK, `Created **${DECK}**, 9 slides.`]) {
      expect((await check(line)).score).toBe(1);
    }
  });

  it("keeps the agent working on a blank slide, and reviews nothing until it is fixed", async () => {
    const { check, prompts } = checker({ rule: "copy/empty-placeholder", review: REVIEW });
    const result = await check(DECK);
    expect(result.score).toBe(0);
    expect(result.reason).toContain("copy/empty-placeholder on slide close");
    expect(prompts).toHaveLength(0);
  });

  it("asks for the deck id when the reply names no deck", async () => {
    const result = await checker({}).check("All done.");
    expect(result.score).toBe(0);
    expect(result.reason).toContain("](/api/slides/host/?deck=<deck id>)");
  });

  it("sends back what the reviewer sees, for at most the configured rounds", async () => {
    const { check, prompts } = checker({ problems: [PROBLEM], review: REVIEW });
    for (let round = 1; round <= 2; round += 1) {
      const result = await check(DECK);
      expect(result.score).toBe(0);
      expect(result.reason).toContain("slide slide-1: Dark text on red. Fix: Make it white.");
    }
    expect((await check(DECK)).score).toBe(1);
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).toContain("A deck about coffee.");
  });

  it("shows the reviewer every slide of a long deck", async () => {
    const { check, prompts } = checker({ slides: 14, review: REVIEW });
    expect((await check(DECK)).score).toBe(1);
    expect(prompts[0]).toContain("Slide slide-14:");
    expect(prompts[0]!.match(/"type":"file"/g)).toHaveLength(14);
  });

  it("delivers a valid deck when the reviewer is unavailable", async () => {
    const { check } = checker({ problems: new Error("Rate limit exceeded"), review: REVIEW });
    expect((await check(DECK)).score).toBe(1);
  });
});

describe("deck a failed run was working on", () => {
  const call = (toolName: string, args: object, result: unknown = {}) => ({
    toolName,
    toolCallId: toolName,
    args,
    result,
  });

  it("reads the last deck from direct calls, programs and program results", () => {
    const direct = call("slides_deck_render", { targetDeck: "q4-review" });
    const program = (code: string) => call("execute_typescript", { code }, { success: true });
    expect(lastDeckId([direct])).toBe("q4-review");
    for (const code of [
      'const targetDeck="q4-review"; await external_slides_deck_lint({ targetDeck });',
      'await external_slides_deck_get_info({ targetDeck: "q4-review" });',
      "const deck = 'q4-review';",
    ]) {
      expect(lastDeckId([program(code)])).toBe("q4-review");
    }
    const created = { success: true, result: { deckId: "new-deck", revision: 1 } };
    expect(lastDeckId([direct, call("execute_typescript", { code: "" }, created)])).toBe(
      "new-deck",
    );
    expect(lastDeckId([direct, call("list_brands", {}, [])])).toBe("q4-review");
    expect(lastDeckId([call("list_brands", {}, []), program("return 1;")])).toBeUndefined();
  });

  it("gives the calling agent the deck link", () => {
    const { savedWork } = deckBuilder();
    expect(savedWork?.([call("slides_deck_render", { targetDeck: "q4-review" })])).toContain(
      `](${slidesDeckLink("q4-review")})`,
    );
    expect(savedWork?.([])).toBeUndefined();
  });
});
