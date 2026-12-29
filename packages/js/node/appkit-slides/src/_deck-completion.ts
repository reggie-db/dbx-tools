/** Verify a delivered deck with the slides service's own checks. */
import type { MastraAgentDefinition, MastraTools } from "@dbx-tools/appkit-mastra";
import { SLIDES_PLUGIN_NAME } from "@dbx-tools/shared-slides";
import { createScorer } from "@mastra/core/evals";
import { z } from "zod";

/** The line a finished reply uses to name its deck. */
export const DECK_ID_LINE = "Deck ID: <id>";
const DECK_ID = /Deck ID[*`]*:[*`\s]*([a-z0-9][a-z0-9-]*)/i;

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

async function call<T extends z.ZodType>(
  tools: MastraTools,
  name: string,
  input: object,
  schema: T,
): Promise<z.output<T>> {
  const tool = tools[`${SLIDES_PLUGIN_NAME}_${name}`];
  if (!tool || !("execute" in tool) || !tool.execute) {
    throw new Error(`Slides tool ${name} is unavailable.`);
  }
  return schema.parse(await tool.execute(input as never, {} as never));
}

async function problemsIn(reply: unknown, tools: MastraTools): Promise<string[]> {
  const deck = typeof reply === "string" ? DECK_ID.exec(reply)?.[1] : undefined;
  if (!deck) return [`The reply needs a line \`${DECK_ID_LINE}\` naming the finished deck`];
  const [validation, lint] = await Promise.all([
    call(tools, "deck_validate", { targetDeck: deck }, ValidationSchema),
    call(tools, "deck_lint", { slideIds: "all", targetDeck: deck }, LintSchema),
  ]);
  return [
    ...(validation.ok ? [] : validation.issues.map(({ message }) => message)),
    // An empty placeholder is only advisory to the linter, but it is a blank slide here.
    ...lint.items
      .filter(({ severity, rule }) => severity === 3 || rule === "copy/empty-placeholder")
      .map(({ rule, slideId }) => (slideId ? `${rule} on slide ${slideId}` : rule)),
  ];
}

/** Native completion check: the agent keeps working until its deck passes. */
export const deckCompletion: NonNullable<MastraAgentDefinition["isTaskComplete"]> = (getTools) => ({
  scorers: [
    createScorer({ id: "deck-finished", description: "The delivered deck passes its checks." })
      .preprocess(async ({ run }) => ({ problems: await problemsIn(run.output, await getTools()) }))
      .generateScore(({ results }) => (results.preprocessStepResult.problems.length === 0 ? 1 : 0))
      .generateReason(({ results }) => {
        const { problems } = results.preprocessStepResult;
        return problems.length === 0
          ? "The deck passes its checks."
          : `Fix these, then reply again: ${problems.join("; ")}.`;
      }),
  ],
});
