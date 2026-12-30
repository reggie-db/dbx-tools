/**
 * A focused Mastra agent that turns one request and its attached files into a deck.
 *
 * Register it beside the slides plugin, list it in another agent's `agents` to delegate
 * to it, and in `mcp.featuredAgents` to offer it to MCP clients.
 *
 * @module
 */
import { createAgent, type MastraAgentDefinition } from "@dbx-tools/appkit-mastra";
import { SLIDES_PLUGIN_NAME, slidesDeckLink } from "@dbx-tools/shared-slides";
import { StreamErrorRetryProcessor } from "@mastra/core/processors";

import { DECK_LINK, deckCompletion, lastDeckId } from "./_deck-completion.ts";

/** Tools whose results the model has to see, so they stay outside Code Mode. */
const DIRECT_TOOLS = [
  "list_brands",
  "get_brand",
  "get_default_brand",
  "create_brand",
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
  "1. Discover slides skills, then use get_skill for dbx-slides-authoring, dbx-slides-presentation-design,",
  "   dbx-slides-business-value and dbx-slides-whole-deck for new slides or dbx-slides-bulk-edit for edits.",
  "   Read their instructions (contents[0].text), not resource manifests. In parallel with deck_list_templates,",
  "   read the business-value editorial index, catalog and recipe index with read_skill_file. Take most new",
  "   slides from the editorial index and read the card of each layout you choose. Return only the",
  "   sections and slots you need. Brand tools are direct calls outside Code Mode.",
  "2. For a new deck about any organization or product, call list_brands first and read its saved",
  "   brand with get_brand. If it has none, create it with create_brand. Do this even when the",
  "   content is invented or the request says unofficial. Use get_default_brand only when the deck is",
  "   about no organization, or when create_brand fails. A saved brand is used as it is: never create",
  "   it again to find another logo, image or color; work with what it has and say what is missing.",
  "   For an existing deck, keep its brand and style unless asked to change them;",
  "   read neighboring and typical slides first and save a named version before touching more than three.",
  "   Set a new deck's fonts from the brand with deck_brand_set: /fonts/text to its sans stack and",
  "   /fonts/display to its display stack (the sans stack when it has none), each copied whole. The",
  "   deck keeps the brand's font names even when it has no file for them, so never swap in Inter or",
  "   a lookalike. Only if a name is refused, use the first family in the stack that deck_fonts_list",
  "   offers, or leave the theme's font when it offers none. When the brand's typography has faces",
  "   or a webFont with a fileRef, then also use those files even if the typeface is",
  "   proprietary: set /typefaces/text for its sans family and /typefaces/display for its display",
  "   family (the sans family when it has none) to { family, faces: [{ src: fileRef, weight, style }] },",
  "   copying each weight and style from the brand (400 and normal for a webFont).",
  "3. Storyboard before writing: return one line per new slide with its claim, component id, evidence or",
  "   image and visual focus. Pick a starter whose sequence fits, fill it in place and add missing layouts",
  "   from the skills. If no starter fits the length or story, assemble individual skill slides from blank.",
  "   Mix light evidence pages with a bold opener, a numerical or visual high point and a clear decision.",
  "4. Return deckId from the program that creates a deck. Confirm the target with deck_get_info. In the write program fetch the chosen slide files in parallel",
  "   and JSON.parse each contents[0].text. Use those actual objects or the starter's slides as the basis",
  "   for most pages. Fill by block id and pointer, preserve distinctive geometry, labels and rules, remove",
  "   unused prompts and notes, recompute data geometry. Adapt, don't rebuild from memory. Return component",
  "   and slide ids together. In blocks the primary color token is blue, never primary. Use real asset ids.",
  "   Pass targetDeck every time. Replace starter slides under their own ids, insert after the preceding id,",
  "   and carry the returned revision as baseRevision. On failure repair the offending field on the same",
  "   source slide. Keep independent writes moving; return compact errors. Check the final order and count.",
  "5. Render the new or changed slides (plus one neighbor on each side when editing an existing deck)",
  "   in one appearance, and fix overlaps, clipped text, empty space and weak layouts. Render again",
  "   only the slides you changed, and stop after two rounds of fixes.",
  "6. After the last write, lint the deck. Return only severity 3 and copy/empty-placeholder findings",
  "   from the program, since the full list can be hundreds of kilobytes, and fix every one.",
  `7. Reply with the deck as the Markdown link ${DECK_LINK}, copied exactly with its title and id, and one line per slide or section you built or changed.`,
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
  "Let the brand set the palette and type. A brand's images with platform web are photographs from its",
  "own site: choose them by alt text and size for covers, picture panels and section openers, on two",
  "or three slides of a long deck. Use app screenshots only on slides about the app, and keep them intact.",
  "Place the mark on the cover and in a quiet footer on light content slides.",
  "Use the presentation-design skill for pacing. Keep room around the main message. Avoid sequences of",
  "interchangeable cards, repetitive headings or a closing page that just repeats the cover.",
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
      "limits; it finds or creates the brand and returns a link " +
      "to the finished deck. Keep that Markdown link, with its URL unchanged, in your reply.",
    instructions: INSTRUCTIONS,
    model: [BUILD_MODEL, DESIGN_MODEL, LAST_MODEL],
    modelOverride: false,
    mcpServers: [SLIDES_PLUGIN_NAME],
    ambientTools: false,
    tools: async (plugins) =>
      (await plugins.generator?.toolkit({
        prefix: "",
        only: ["list_brands", "get_brand", "get_default_brand", "create_brand"],
      })) ?? {},
    workspace: () => undefined,
    codeMode: { transport: "auto", direct: DIRECT_TOOLS, timeout: 120_000 },
    attachmentReferences: true,
    savedWork: (toolResults) => {
      const deck = lastDeckId(toolResults);
      return deck
        ? `It stopped while working on [this deck](${slidesDeckLink(deck)}), which keeps every change ` +
            "saved so far. Give the user that link and say the deck may be unfinished."
        : undefined;
    },
    isTaskComplete: deckCompletion({
      models: [DESIGN_MODEL, LAST_MODEL],
      rounds: REVIEW_ROUNDS,
    }),
    // AI Decide takes over from here; this is a limit only where it is unavailable.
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
