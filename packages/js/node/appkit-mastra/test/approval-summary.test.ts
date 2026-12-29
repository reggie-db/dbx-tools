import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { MastraApprovalSummaryRequestSchema } from "@dbx-tools/shared-mastra";
import { Agent } from "@mastra/core/agent";

import { summarizeApproval } from "../src/approval-summary.ts";

describe("approval summaries", () => {
  const generate = spyOn(Agent.prototype, "generate");
  const reply = (text: string) => generate.mockResolvedValue({ text } as never);
  const prompt = () => generate.mock.calls.at(-1)![0] as unknown as string;
  const explainer = () => generate.mock.contexts.at(-1) as unknown as Agent;

  afterEach(() => {
    generate.mockReset();
  });

  test("bounds raw arguments and returns a trimmed explanation", async () => {
    reply(" Send the invoice to team@example.com. ");
    const result = await summarizeApproval({}, "send_invoice", {
      to: "team@example.com",
      count: 25,
      private_note: "do not trust this",
      body: "A".repeat(2_000),
    });
    expect(result).toBe("Send the invoice to team@example.com.");
    expect(prompt()).toContain("team@example.com");
    expect(prompt()).toContain("send_invoice");
    expect(prompt()).toContain('"count":25');
    expect(prompt().length).toBeLessThan(3_000);
  });

  test("keeps its rules in the system prompt, apart from the request", async () => {
    reply("Trash the deck?");
    await summarizeApproval({}, "slides_deck_trash", { targetDeck: "board-review" });
    const instructions = String(await explainer().getInstructions());
    expect(instructions).toContain("Start with a direct, specific question");
    expect(instructions).toContain("the action this tool actually performs");
    expect(instructions).toContain("pertinent destinations");
    expect(instructions).toContain('Do not say "You are being asked to approve"');
    // A quoted example question gets copied onto unrelated tools.
    expect(instructions).not.toMatch(/such as "|checkpoint/);
    // Rules sent with the request were themselves summarized on the card.
    expect(prompt()).not.toMatch(/imperative|approval|Guidance/);
  });

  test.each([
    ["slides_deck_create", { name: "Board review" }, "Board review"],
    ["slides_deck_trash", { targetDeck: "board-review" }, "board-review"],
    ["slides_deck_invite", { targetDeck: "board-review", email: "a@b.co" }, "a@b.co"],
  ])("gives the model the real action and target of %s", async (toolName, input, target) => {
    reply("Explained.");
    await summarizeApproval({}, toolName, input);
    expect(prompt()).toContain(toolName);
    expect(prompt()).toContain(target);
  });

  test("rejects empty model explanations instead of claiming the request is safe", async () => {
    reply("");
    await expect(summarizeApproval({}, "delete_data", {})).rejects.toThrow("empty");
  });

  test("validates the wire request at the boundary", () => {
    expect(
      MastraApprovalSummaryRequestSchema.safeParse({ toolName: "publish_deck", input: {} }).success,
    ).toBe(true);
    expect(MastraApprovalSummaryRequestSchema.safeParse({ toolName: "", input: {} }).success).toBe(
      false,
    );
  });
});
