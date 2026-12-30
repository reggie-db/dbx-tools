/** Verify a delivered deck with the slides service's own checks, then by looking at it. */
import type {
  CompletionCheckContext,
  DelegatedToolResult,
  MastraTools,
} from "@dbx-tools/appkit-mastra";
import { log, toError } from "@dbx-tools/shared-core";
import { SLIDES_PLUGIN_NAME, slidesDeckLink } from "@dbx-tools/shared-slides";
import { createScorer } from "@mastra/core/evals";
import { z } from "zod";

import { type RenderedSlide, reviewSlides } from "./_deck-review.ts";

const logger = log.logger("slides/deck-builder");

/** The Markdown link a finished reply uses to name its deck. */
export const DECK_LINK = `[<deck title>](${slidesDeckLink("DECK_ID").replace("DECK_ID", "<deck id>")})`;

/** Deck named by the first deck link in a reply. */
export function linkedDeckId(reply: string): string | undefined {
  const [before, after] = DECK_LINK.slice(DECK_LINK.indexOf("](")).split("<deck id>");
  const start = reply.indexOf(before!);
  if (start < 0) return undefined;
  const rest = reply.slice(start + before!.length);
  const id = rest.slice(0, Math.max(0, rest.indexOf(after!)));
  return /^[a-z0-9][a-z0-9-]*$/i.test(id) ? id : undefined;
}

const DeckIdSchema = z.string().regex(/^[a-z0-9][a-z0-9-]*$/i);

/** Where a finished call can name its deck: a slides tool's own fields, or a Code Mode program. */
const DeckCallSchema = z
  .object({
    args: z
      .object({
        targetDeck: DeckIdSchema.optional().catch(undefined).describe("Deck a slides tool used."),
        code: z.string().optional().catch(undefined).describe("Code Mode program."),
      })
      .optional()
      .catch(undefined)
      .describe("Tool input."),
    result: z
      .object({
        result: z
          .object({
            deckId: DeckIdSchema.optional().catch(undefined).describe("Deck the program returned."),
          })
          .optional()
          .catch(undefined)
          .describe("Value a Code Mode program returned."),
      })
      .optional()
      .catch(undefined)
      .describe("Tool output."),
  })
  .describe("Fields of a tool call that can name a deck.");

/** A deck id written into a program, such as `targetDeck: "q4-review"` or `const deck = "q4-review"`. */
const DECK_IN_CODE = /\b(?:targetDeck|deckId|deck)["']?\s*[:=]\s*["'`]([a-z0-9][a-z0-9-]*)["'`]/gi;

/** Deck a run used last, so a run that fails can still name it. */
export function lastDeckId(results: readonly DelegatedToolResult[]): string | undefined {
  for (const entry of [...results].reverse()) {
    const { args, result } = DeckCallSchema.parse(entry);
    const deck =
      args?.targetDeck ??
      result?.result?.deckId ??
      [...(args?.code ?? "").matchAll(DECK_IN_CODE)].at(-1)?.[1];
    if (deck) return deck;
  }
  return undefined;
}

const ValidationSchema = z
  .object({
    ok: z.boolean().describe("Whether the deck passes schema validation."),
    issues: z
      .array(z.object({ message: z.string().describe("What is wrong.") }))
      .describe("Validation problems."),
  })
  .describe("Native deck validation result.");

const LintSchema = z
  .object({
    items: z
      .array(
        z.object({
          severity: z.number().describe("Finding severity; 3 blocks delivery."),
          rule: z.string().describe("Lint rule id."),
          slideId: z.string().optional().describe("Affected slide."),
        }),
      )
      .describe("Lint findings."),
  })
  .describe("Native deck lint result.");

const InfoSchema = z
  .object({
    sections: z
      .array(
        z.object({
          slides: z
            .array(z.object({ id: z.string().describe("Slide id.") }))
            .describe("Slides in order."),
        }),
      )
      .describe("Deck sections in order."),
    brand: z
      .object({ appearance: z.string().optional().describe("Appearance the deck opens in.") })
      .optional()
      .describe("Brand kit saved with the deck."),
  })
  .describe("Native deck info result.");

const RenderedSchema = z
  .object({
    value: z
      .array(
        z.object({
          type: z.string().describe("Content kind."),
          data: z.string().optional().describe("Base64 image bytes."),
          mediaType: z.string().optional().describe("Image media type."),
        }),
      )
      .describe("Text and images the render returned."),
  })
  .describe("Model-facing output of the native render tool.");

/** Images one native render call returns at most. */
const RENDER_BATCH = 12;

async function call(tools: MastraTools, name: string, input: object) {
  const tool = tools[`${SLIDES_PLUGIN_NAME}_${name}`];
  if (!tool || !("execute" in tool) || !tool.execute) {
    throw new Error(`Slides tool ${name} is unavailable.`);
  }
  return { tool, result: await tool.execute(input as never, {} as never) };
}

async function read<T extends z.ZodType>(
  tools: MastraTools,
  name: string,
  input: object,
  schema: T,
): Promise<z.output<T>> {
  return schema.parse((await call(tools, name, input)).result);
}

async function problemsIn(deck: string, tools: MastraTools): Promise<string[]> {
  const [validation, lint] = await Promise.all([
    read(tools, "deck_validate", { targetDeck: deck }, ValidationSchema),
    read(tools, "deck_lint", { slideIds: "all", targetDeck: deck }, LintSchema),
  ]);
  return [
    ...(validation.ok ? [] : validation.issues.map(({ message }) => message)),
    // An empty placeholder is only advisory to the linter, but it is a blank slide here.
    ...lint.items
      .filter(({ severity, rule }) => severity === 3 || rule === "copy/empty-placeholder")
      .map(({ rule, slideId }) => (slideId ? `${rule} on slide ${slideId}` : rule)),
  ];
}

async function renderSlides(deck: string, tools: MastraTools): Promise<RenderedSlide[]> {
  const info = await read(tools, "deck_get_info", { targetDeck: deck }, InfoSchema);
  const ids = info.sections.flatMap(({ slides }) => slides.map(({ id }) => id));
  const theme = info.brand?.appearance === "dark" ? "dark" : "light";
  const rendered: RenderedSlide[] = [];
  for (let start = 0; start < ids.length; start += RENDER_BATCH) {
    const slideIds = ids.slice(start, start + RENDER_BATCH);
    const { tool, result } = await call(tools, "deck_render", {
      targetDeck: deck,
      slideIds,
      themes: [theme],
    });
    const output =
      "toModelOutput" in tool ? await tool.toModelOutput?.(result as never) : undefined;
    const images = RenderedSchema.parse(output).value.flatMap(({ data, mediaType }) =>
      data && mediaType ? [{ data, mediaType }] : [],
    );
    if (images.length !== slideIds.length) {
      throw new Error(`Rendered ${images.length} of ${slideIds.length} slides.`);
    }
    rendered.push(...images.map((image, index) => ({ id: slideIds[index]!, ...image })));
  }
  return rendered;
}

/** How a finished deck is looked at. */
export interface DeckReview {
  /** Reviewing model, then its fallbacks. They must accept images. */
  models: readonly string[];
  /** Reviews one run may use. The deck is delivered after the fixes for the last one. */
  rounds: number;
}

/**
 * Native completion check: the agent keeps working until its deck passes. The slides
 * service's checks run on every reply; the review runs only on a deck that passes them.
 * A review that cannot run is logged and does not hold back a valid deck.
 */
export const deckCompletion = (review?: DeckReview) => (run: CompletionCheckContext) => {
  let reviews = 0;
  const check = async (reply: unknown, request: string): Promise<string[]> => {
    const deck = typeof reply === "string" ? linkedDeckId(reply) : undefined;
    if (!deck) return [`The reply needs the link \`${DECK_LINK}\` to the finished deck`];
    const tools = await run.tools();
    const problems = await problemsIn(deck, tools);
    if (problems.length > 0 || !review || reviews >= review.rounds) return problems;
    reviews += 1;
    try {
      const [slides, models] = await Promise.all([
        renderSlides(deck, tools),
        run.models(...review.models),
      ]);
      return await reviewSlides(slides, request, models);
    } catch (cause) {
      logger.warn("deck delivered without a visual review", {
        deck,
        error: toError(cause),
      });
      return [];
    }
  };
  return {
    scorers: [
      createScorer({ id: "deck-finished", description: "The delivered deck passes its checks." })
        .preprocess(async ({ run: { input, output } }) => {
          const { originalTask } = (input ?? {}) as { originalTask?: string };
          return { problems: await check(output, originalTask ?? "") };
        })
        .generateScore(({ results }) =>
          results.preprocessStepResult.problems.length === 0 ? 1 : 0,
        )
        .generateReason(({ results }) => {
          const { problems } = results.preprocessStepResult;
          return problems.length === 0
            ? "The deck passes its checks."
            : `Fix these, then reply again:\n${problems.map((problem) => `- ${problem}`).join("\n")}`;
        }),
    ],
  };
};
