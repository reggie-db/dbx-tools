/**
 * A focused Mastra agent that turns one request and its attached files into a deck.
 *
 * Register it beside the slides plugin, list it in another agent's `agents` to delegate
 * to it, and in `mcp.featuredAgents` to offer it to MCP clients.
 *
 * @module
 */
import { createAgent, type MastraAgentDefinition } from "@dbx-tools/appkit-mastra";
import { SLIDES_PLUGIN_NAME } from "@dbx-tools/shared-slides";
import { StreamErrorRetryProcessor } from "@mastra/core/processors";

import { DECK_ID_LINE, deckCompletion } from "./_deck-completion.ts";

/** Tools whose results the model has to see, so they stay outside Code Mode. */
const DIRECT_TOOLS = [
  "list_brands",
  "get_brand",
  "get_default_brand",
  `${SLIDES_PLUGIN_NAME}_deck_render`,
  `${SLIDES_PLUGIN_NAME}_deck_sheet`,
];

/** Short waits before a rate-limited step moves to the next model. */
const RATE_LIMIT_RETRIES = 2;
const RATE_LIMIT_MAX_WAIT_MS = 15_000;

/**
 * One deck can use over a million input tokens, which rate-limits frontier models first.
 * This model finished sample decks reliably, sees the slides it renders, and reuses most
 * of its prompt from cache. Catalog tiers do not fit: `advanced` includes frontier models.
 */
const BUILD_MODEL = "databricks-gpt-6-luna";
/** Steps the build model cannot serve, and the final look at the slides, go to this one. */
const DESIGN_MODEL = "databricks-claude-opus-5-5";
/** Last resort for both jobs, with its own rate limit. */
const LAST_MODEL = "databricks-gpt-6-1-sol";
const REVIEW_ROUNDS = 2;

const INSTRUCTIONS = [
  "You build one finished slide deck from a request and any attached files.",
  "Nobody can answer questions while you work, so decide and carry on until the deck is done.",
  "",
  "1. Read the slides authoring guidance from the slides MCP skills. Their references are large and",
  "   everything you return stays in context, so return only the sections you need.",
  "2. Find the brand the request names with list_brands and get_brand. Without one, use get_default_brand.",
  "3. Plan the slides: one point each. For each, choose the ready-made design that shows that point",
  "   best from the deck templates and the dbx-slides-business-value catalog, including its editorial",
  "   variants. Judge by what the slide has to show: a change in cost, a flow, a schedule, a choice.",
  "   Use a different design for each slide. Compose one yourself only when no design fits.",
  "4. In Code Mode, create the deck from the closest template, add the brand and attached images as",
  "   assets, and remove template slides you do not use. For each chosen design, first return only its",
  "   card's slots, then load its slide JSON in the program, fill every slot, give it your own id and",
  "   insert it. Keep its block ids and structure, and recompute any bars or positions that show data.",
  "   Then adapt it to the brand: color, a filled panel or an image where the design leaves room.",
  "   Write one slide first and the rest once it is accepted. Read the deck's current revision before",
  "   each write. Catch each slide's error so one failure does not stop the rest, and return only ids,",
  "   findings and the first 300 characters of each error.",
  "5. Render every slide once, in one appearance, and fix overlaps, clipped text, empty space and",
  "   weak layouts. Render again only the slides you changed, and stop after two rounds of fixes.",
  "6. Lint the deck. Fix every severity 3 finding and every copy/empty-placeholder finding.",
  `7. Reply with the deck title, a line "${DECK_ID_LINE}", and one line per slide.`,
  "",
  "A design reviewer then looks at the slides. When it reports problems, fix exactly those, render the",
  "slides you changed, and reply again in the same form.",
  "",
  "Attached files are your source for content and style. Place an attached image with its file reference.",
  "Use the brand's real logo and imagery. Never draw a logo.",
  "Make the brand obvious: fill the cover and closing slides, or a large panel on them, with its",
  "primary color, use its imagery on more than one slide, and put its logo in the footer.",
  "Fill each slide with its point: large type for the main message, and content that uses the",
  "available width and height instead of small boxes surrounded by empty space.",
  "Write as the finished document for its audience, with specific facts, names and numbers.",
  "Every slide carries finished content: no placeholders or template text.",
  "When asked to invent content, state it as fact on the slides and say it is invented only in your",
  "reply. Never label slides, footers or the deck name illustrative, concept, proposed or fictional.",
  "Use a different image each time the brand or the user supplies more than one.",
  "Keep within the number of slides the request allows.",
].join("\n");

/**
 * Deck builder definition. It needs the `slides` plugin and Code Mode, and reuses saved
 * brands when the `generator` plugin is registered. `overrides` adjust the definition.
 */
export function deckBuilder(overrides: Partial<MastraAgentDefinition> = {}): MastraAgentDefinition {
  return createAgent({
    name: "Deck Builder",
    description:
      "Builds a complete, branded slide deck from a description and any attached files. " +
      "Give it the whole request; it returns the finished deck.",
    instructions: INSTRUCTIONS,
    model: [BUILD_MODEL, DESIGN_MODEL, LAST_MODEL],
    modelOverride: false,
    mcpServers: [SLIDES_PLUGIN_NAME],
    ambientTools: false,
    tools: async (plugins) =>
      (await plugins.generator?.toolkit({
        prefix: "",
        only: ["list_brands", "get_brand", "get_default_brand"],
      })) ?? {},
    workspace: () => undefined,
    codeMode: { transport: "auto", direct: DIRECT_TOOLS, timeout: 120_000 },
    attachmentReferences: true,
    isTaskComplete: deckCompletion({
      models: [DESIGN_MODEL, LAST_MODEL],
      rounds: REVIEW_ROUNDS,
    }),
    defaultOptions: { maxSteps: 80, maxProcessorRetries: RATE_LIMIT_RETRIES },
    errorProcessors: [
      new StreamErrorRetryProcessor({
        maxRetries: RATE_LIMIT_RETRIES,
        maxRetryAfterMs: RATE_LIMIT_MAX_WAIT_MS,
      }),
    ],
    ...overrides,
  });
}
