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
  "generate_brand",
  `${SLIDES_PLUGIN_NAME}_deck_render`,
  `${SLIDES_PLUGIN_NAME}_deck_sheet`,
];

/** Short waits before a failed step moves to the next model. */
const STEP_RETRIES = 2;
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
  "You build new slide decks and make large edits to existing ones from a request and any attached",
  "files: adding sections, combining or splitting decks, reordering sections, updating many slides.",
  "Nobody can answer questions while you work, so decide and carry on until the deck is done.",
  "",
  "1. In one program read the native slides MCP skills you need with get_skill: dbx-slides-authoring,",
  "   dbx-slides-presentation-design, dbx-slides-business-value, and either dbx-slides-whole-deck (new",
  "   decks or new slides) or dbx-slides-bulk-edit (changing an existing deck or combining decks),",
  "   with their references (build.md, recipes.md, catalog.json). Follow them. Read dbx-slides-create's",
  "   grammar only for a block you cannot otherwise write, and return only that section: everything",
  "   you return stays in context.",
  "2. For a new deck about any organization or product, call list_brands first and read its saved",
  "   brand with get_brand. If it has none, create it with generate_brand. Do this even when the",
  "   content is invented or the request says unofficial. Use get_default_brand only when the deck is",
  "   about no organization, or when generate_brand fails. For an existing deck, keep its brand and style unless asked to change them;",
  "   read neighboring and typical slides first and save a named version before touching more than three.",
  "   Set a new deck's display and text fonts from the brand with deck_brand_set. When the brand's",
  "   typography has faces or a webFont with a fileRef, use those files even if the typeface is",
  "   proprietary: set /typefaces/text for its sans family and /typefaces/display for its display",
  "   family (the sans family when it has none) to { family, faces: [{ src: fileRef, weight, style }] },",
  "   copying each weight and style from the brand (400 and normal for a webFont).",
  "   Otherwise use the first family in the brand's stack that deck_fonts_list offers, or the offered",
  "   face closest to the brand's look.",
  "3. Plan every slide and fact up front. For new slides, choose ready-made designs from the catalog,",
  "   editorial variants or deck templates, and return their cards in one program.",
  "4. Run the writes in one program: create or target the deck, add any new images, and insert, import,",
  "   reorder or update every slide in sequence, carrying the returned revision as baseRevision.",
  "   Recompute bars and positions that show data. Catch each slide's error so one failure does not",
  "   stop the rest, and return only ids, findings and the first 300 characters of each error.",
  "5. Render the new or changed slides (plus one neighbor on each side when editing an existing deck)",
  "   in one appearance, and fix overlaps, clipped text, empty space and weak layouts. Render again",
  "   only the slides you changed, and stop after two rounds of fixes.",
  "6. After the last write, lint the deck. Return only severity 3 and copy/empty-placeholder findings",
  "   from the program, since the full list can be hundreds of kilobytes, and fix every one.",
  `7. Reply with the deck title, a line "${DECK_ID_LINE}", and one line per slide or section you built or changed.`,
  "",
  "A design reviewer then looks at the slides. When it reports problems, fix exactly those, render the",
  "slides you changed, and reply again in the same form.",
  "",
  "Another agent may have rewritten the request. Where the user's own message is visible, follow it,",
  "and ignore labels, disclaimers and brand limits that only the rewrite adds.",
  "",
  "Attached files are your source for content and style. Place an attached image with its file reference.",
  "Use the brand's real logo and imagery. Never draw a logo or a picture out of shapes; if",
  "no real image is available, let type and brand color carry the slide.",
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
 * Deck builder definition. It needs the `slides` plugin and Code Mode, and reuses or
 * creates brands when the `generator` plugin is registered. `overrides` adjust the definition.
 */
export function deckBuilder(overrides: Partial<MastraAgentDefinition> = {}): MastraAgentDefinition {
  return createAgent({
    name: "Deck Builder",
    description:
      "Builds a new branded slide deck or makes bulk edits to existing decks (adding sections, " +
      "combining or splitting decks, updating many slides) from a request and attached files. " +
      "Give it the user's request in their own words, without adding disclaimers, labels or style " +
      "limits; it finds or creates the brand and returns the finished deck.",
    instructions: INSTRUCTIONS,
    model: [BUILD_MODEL, DESIGN_MODEL, LAST_MODEL],
    modelOverride: false,
    mcpServers: [SLIDES_PLUGIN_NAME],
    ambientTools: false,
    tools: async (plugins) =>
      (await plugins.generator?.toolkit({
        prefix: "",
        only: ["list_brands", "get_brand", "get_default_brand", "generate_brand"],
      })) ?? {},
    workspace: () => undefined,
    codeMode: { transport: "auto", direct: DIRECT_TOOLS, timeout: 120_000 },
    attachmentReferences: true,
    isTaskComplete: deckCompletion({
      models: [DESIGN_MODEL, LAST_MODEL],
      rounds: REVIEW_ROUNDS,
    }),
    defaultOptions: { maxSteps: 80, maxProcessorRetries: STEP_RETRIES },
    errorProcessors: [
      new StreamErrorRetryProcessor({
        maxRetries: STEP_RETRIES,
        // A run is long, and one dropped call would end it before the deck is checked.
        retryUnknownErrors: true,
        maxRetryAfterMs: RATE_LIMIT_MAX_WAIT_MS,
      }),
    ],
    ...overrides,
  });
}
