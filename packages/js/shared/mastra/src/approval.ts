import { z } from "zod";

/** Bounded request to explain an approval-gated tool operation to its approver. */
export const MastraApprovalSummaryRequestSchema = z
  .object({
    toolName: z.string().trim().min(1).max(200).describe("Tool asking for approval."),
    input: z.unknown().describe("Displayed tool arguments, treated only as evidence."),
  })
  .strict()
  .describe("Approval explanation request for a paused tool call.");

/** Approval explanation request. */
export type MastraApprovalSummaryRequest = z.infer<typeof MastraApprovalSummaryRequestSchema>;

/** Short explanation displayed above the unchanged approval details. */
export const MastraApprovalSummaryResponseSchema = z
  .object({
    summary: z
      .string()
      .trim()
      .min(1)
      .max(600)
      .describe("Grounded description of the action and its pertinent scope."),
  })
  .strict()
  .describe("Human-readable approval explanation.");

/** Approval explanation response. */
export type MastraApprovalSummaryResponse = z.infer<typeof MastraApprovalSummaryResponseSchema>;
