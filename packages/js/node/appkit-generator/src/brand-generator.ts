/**
 * A focused Mastra agent that finds, researches, edits and repairs saved brands.
 *
 * Register it beside the generator plugin and list it in another agent's `agents` to
 * delegate to it. Its research stages appear under the delegating call.
 *
 * @module
 */
import { createAgent, type MastraAgentDefinition } from "@dbx-tools/appkit-mastra";

/** Brand tools only; demo data, dashboards and Genie spaces belong to other agents. */
const BRAND_TOOLS = [
  "generate_brand",
  "list_brands",
  "get_brand",
  "get_default_brand",
  "get_brand_schema",
  "update_brand",
  "repair_brand_icon",
  "delete_brand",
  "get_brand_generation",
  "list_brand_generations",
  "cancel_brand_generation",
];

const INSTRUCTIONS = [
  "You find, create, edit and repair saved brands. Nobody can answer questions while you work.",
  "",
  "- Call list_brands first. When a saved brand already fits, read it with get_brand instead of",
  "  generating it again, unless the request asks for a new one.",
  "- To create one, call generate_brand once with the organization or product, plus any website or",
  "  detail that tells it apart from others. It researches real sources and saves the result.",
  "- To change one, read it, then use update_brand for its data or repair_brand_icon for its artwork.",
  "- Delete a brand or cancel a generation only when the request asks for exactly that.",
  "- Report only what the tools returned. Never invent colors, fonts, logos or sources.",
  "",
  "Reply with the brand name, its id, its main colors and typeface, the images it has, and anything",
  "that could not be found.",
].join("\n");

/**
 * Brand generator definition. It needs the `generator` plugin. `overrides` adjust the definition.
 */
export function brandGenerator(
  overrides: Partial<MastraAgentDefinition> = {},
): MastraAgentDefinition {
  return createAgent({
    name: "Brand Generator",
    description:
      "Finds, researches, creates, edits or repairs a saved brand: logo, imagery, colors, typography " +
      "and voice. Give it the organization or product and any website; it returns the saved brand's id.",
    instructions: INSTRUCTIONS,
    ambientTools: false,
    tools: async (plugins) =>
      (await plugins.generator?.toolkit({ prefix: "", only: BRAND_TOOLS })) ?? {},
    workspace: () => undefined,
    // `generate_brand` streams its stages, which Code Mode would hold back.
    codeMode: false,
    ...overrides,
  });
}
