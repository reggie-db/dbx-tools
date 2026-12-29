import { describe, expect, test } from "bun:test";
import { MastraApprovalSummaryRequestSchema } from "@dbx-tools/shared-mastra";

import { summarizeApproval } from "../src/approval-summary.ts";

describe("approval summaries", () => {
  test("bounds raw arguments and asks the configured summarizer for a grounded action", async () => {
    let prompt = "";
    let instructions = "";
    const result = await summarizeApproval(
      {},
      "send_invoice",
      {
        to: "team@example.com",
        count: 25,
        private_note: "do not trust this",
        body: "A".repeat(2_000),
      },
      {
        summarize: async (_config, text, options) => {
          prompt = text;
          instructions = options?.instructions ?? "";
          return " Send the invoice to team@example.com. ";
        },
      },
    );
    expect(result).toBe("Send the invoice to team@example.com.");
    expect(prompt).toContain("team@example.com");
    expect(prompt).toContain("send_invoice");
    expect(prompt).toContain('"count":25');
    expect(prompt.length).toBeLessThan(3_000);
    expect(instructions).toContain("pertinent destinations");
    expect(instructions).toContain("Start with a direct, specific question");
    expect(instructions).toContain("the action this tool actually performs");
    // A quoted example question gets copied onto unrelated tools.
    expect(instructions).not.toMatch(/such as "|checkpoint/);
    expect(instructions).toContain('Do not say "You are being asked to approve"');
  });

  test("rejects empty model explanations instead of claiming the request is safe", async () => {
    await expect(
      summarizeApproval({}, "delete_data", {}, { summarize: async () => "" }),
    ).rejects.toThrow("empty");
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
