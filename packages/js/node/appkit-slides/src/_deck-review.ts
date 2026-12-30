/** Have a stronger model look at a finished deck before it is delivered. */
import { RESPONSES_PROVIDER_OPTIONS } from "@dbx-tools/appkit-mastra";
import { log } from "@dbx-tools/shared-core";
import { Agent, type ModelWithRetries } from "@mastra/core/agent";
import { z } from "zod";

const logger = log.logger("slides/deck-review");

const ReviewSchema = z
  .object({
    problems: z
      .array(
        z.object({
          slideId: z.string().describe("Id of the slide with the problem."),
          problem: z.string().describe("What a viewer sees wrong, and where on the slide."),
          fix: z.string().describe("The smallest change that fixes it."),
        }),
      )
      .describe("Problems worth another round of work, worst first. Empty when there are none."),
  })
  .describe("Visual review of a rendered deck.");

const INSTRUCTIONS = [
  "You are the last design review before a slide deck is delivered. You see every slide as rendered.",
  "Report only problems a viewer would notice:",
  "- text that is hard to read against what is behind it, such as dark text on a saturated color",
  "- images cropped through lettering, a face or their subject, stretched, or repeated across slides",
  "- a screenshot or photo whose own background shows as a box or strip on a different color",
  "- text or shapes that overlap, run off the slide or are cut short",
  "- a slide that is mostly empty, whose text is too small to present, or whose image is a small box",
  "  beside unused space when it could fill a side or the background",
  "- neighboring slides with the same layout, or a deck that repeats one arrangement of cards",
  "- a run of plain slides where the brand's color and imagery barely appear",
  "- a missing or illegible logo, or a cover that does not look like the brand",
  "- leftover placeholder text, or labels such as concept or illustrative that nobody asked for",
  "When the request edits an existing deck, check that added or imported slides match the rest of",
  "the deck, and do not ask to redesign untouched slides.",
  "Suggest fixes that keep the slide bold: enlarge, fill or recolor before shrinking or removing.",
  "Do not report taste, wording or ideas for more content. Report at most two problems per slide.",
  "Name the slide by the id given above its image. Return an empty list when the deck is ready.",
].join("\n");

/** One rendered slide. */
export interface RenderedSlide {
  id: string;
  /** Base64 image bytes. */
  data: string;
  mediaType: string;
}

/** Problems the reviewer found, one line each. */
export async function reviewSlides(
  slides: readonly RenderedSlide[],
  request: string,
  model: ModelWithRetries[],
): Promise<string[]> {
  const reviewer = new Agent({
    id: "deck_reviewer",
    name: "Deck Reviewer",
    instructions: INSTRUCTIONS,
    model,
  });
  const result = await reviewer.generate(
    [
      {
        role: "user",
        content: [
          { type: "text", text: `The deck was requested like this:\n${request}` },
          ...slides.flatMap(({ id, data, mediaType }) => [
            { type: "text" as const, text: `Slide ${id}:` },
            { type: "file" as const, data, mediaType },
          ]),
        ],
      },
    ],
    {
      structuredOutput: { schema: ReviewSchema, jsonPromptInjection: "system" },
      providerOptions: RESPONSES_PROVIDER_OPTIONS,
    },
  );
  logger.info("deck reviewed", {
    model: result.response?.modelId,
    slides: slides.length,
    inputTokens: result.usage.inputTokens,
    outputTokens: result.usage.outputTokens,
  });
  return ReviewSchema.parse(result.object).problems.map(
    ({ slideId, problem, fix }) => `slide ${slideId}: ${problem} Fix: ${fix}`,
  );
}
