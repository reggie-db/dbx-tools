/**
 * Browser-safe AI Decide virtual models, session records and the upgrade tool contract.
 *
 * @module
 */

import {
  AI_DECIDE_AUTO_TIER,
  AiDecideObservationSchema,
  AiDecideTierSchema,
  ReasoningEffortSchema,
  TIERS,
  type AiDecideObservation,
  type AiDecideTier,
} from "@dbx-tools/shared-model";
import { z } from "zod";

import { virtualModelName } from "./virtual-models.ts";

/** Prefix of every AI Decide virtual model id; the tier follows it. */
export const AI_DECIDE_MODEL_PREFIX = "ai-decide-";

/** Virtual model id that routes through AI Decide within one tier. */
export function aiDecideModelId(tier: AiDecideTier): string {
  return `${AI_DECIDE_MODEL_PREFIX}${tier}`;
}

/** AI Decide tiers, automatic routing first. */
export const AI_DECIDE_TIERS: readonly AiDecideTier[] = [AI_DECIDE_AUTO_TIER, ...TIERS];

/** AI Decide virtual model ids in {@link AI_DECIDE_TIERS} order. */
export const AI_DECIDE_MODEL_IDS: readonly string[] = AI_DECIDE_TIERS.map(aiDecideModelId);

/** Tier named by an AI Decide virtual model id, with an optional dbx/databricks namespace. */
export function aiDecideTierFromModelId(value: string | undefined): AiDecideTier | undefined {
  const name = virtualModelName(value);
  if (!name?.startsWith(AI_DECIDE_MODEL_PREFIX)) return undefined;
  const parsed = AiDecideTierSchema.safeParse(name.slice(AI_DECIDE_MODEL_PREFIX.length));
  return parsed.success ? parsed.data : undefined;
}

/** Concrete endpoint selected by an AI Decide virtual model. */
export const AI_DECIDE_SELECTED_MODEL_HEADER = "x-dbx-tools-ai-decide-model";

/** Decision confidence returned by AI Decide when available. */
export const AI_DECIDE_CONFIDENCE_HEADER = "x-dbx-tools-ai-decide-confidence";

/** Decision record identifier; read the full record from the decision route. */
export const AI_DECIDE_DECISION_HEADER = "x-dbx-tools-ai-decide-decision";

/** How the routed model was obtained (see `AiDecideSourceSchema`). */
export const AI_DECIDE_SOURCE_HEADER = "x-dbx-tools-ai-decide-source";

/** Client-supplied routing session, present only when the session routes can address it. */
export const AI_DECIDE_SESSION_HEADER = "x-dbx-tools-ai-decide-session";

/** Public service handling this decision, distinct from its underlying model. */
export const AI_DECIDE_SERVICE_HEADER = "x-dbx-tools-ai-decide-service";

/** Upstream-reported model used to make the decision, when available. */
export const AI_DECIDE_DECISION_MODEL_HEADER = "x-dbx-tools-ai-decide-decision-model";

/** Upstream-reported input tokens spent on the originating decision. */
export const AI_DECIDE_INPUT_TOKENS_HEADER = "x-dbx-tools-ai-decide-input-tokens";

/** Upstream-reported output tokens spent on the originating decision. */
export const AI_DECIDE_OUTPUT_TOKENS_HEADER = "x-dbx-tools-ai-decide-output-tokens";

/** Upstream-reported or SDK-summed total tokens spent on the originating decision. */
export const AI_DECIDE_TOTAL_TOKENS_HEADER = "x-dbx-tools-ai-decide-total-tokens";

/** Reported decision metadata, shared by inference and decision-lookup responses. */
export function aiDecideReportedHeaders(
  observation: AiDecideObservation,
): Readonly<Record<string, string>> {
  return {
    ...(observation.decisionService
      ? { [AI_DECIDE_SERVICE_HEADER]: observation.decisionService }
      : {}),
    ...(observation.decisionModel
      ? { [AI_DECIDE_DECISION_MODEL_HEADER]: observation.decisionModel }
      : {}),
    ...(observation.usage?.inputTokens !== undefined
      ? { [AI_DECIDE_INPUT_TOKENS_HEADER]: String(observation.usage.inputTokens) }
      : {}),
    ...(observation.usage?.outputTokens !== undefined
      ? { [AI_DECIDE_OUTPUT_TOKENS_HEADER]: String(observation.usage.outputTokens) }
      : {}),
    ...(observation.usage?.totalTokens !== undefined
      ? { [AI_DECIDE_TOTAL_TOKENS_HEADER]: String(observation.usage.totalTokens) }
      : {}),
  };
}

/** Name of the client-side tool that asks the gateway for a stronger model. */
export const AI_DECIDE_UPGRADE_TOOL = "request_model_upgrade";

/** Model-facing description of {@link AI_DECIDE_UPGRADE_TOOL}. */
export const AI_DECIDE_UPGRADE_TOOL_DESCRIPTION =
  "Request a stronger model when investigation shows the remaining work exceeds the current model, especially substantive planning, unresolved reasoning failures, or cross-package changes. Routing is sticky for the session, so use this tool to escalate instead of waiting for automatic reselection. The next request uses a different model with a strictly higher measured capability level; at most one upgrade applies per turn and it persists for later turns.";

export const AiDecideUpgradeInputSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .describe("Why the remaining work requires a stronger model."),
  })
  .strict()
  .describe("Request an upward-only model upgrade for the rest of the session.");

export type AiDecideUpgradeInput = z.infer<typeof AiDecideUpgradeInputSchema>;

export const AiDecideUpgradeSchema = AiDecideUpgradeInputSchema.extend({
  tier: AiDecideTierSchema,
  fromModel: z
    .string()
    .min(1)
    .describe("Concrete model excluded from the upgraded pool on every profile."),
  minimumLevel: z
    .number()
    .int()
    .nonnegative()
    .describe("Minimum measured capability level on revision 1 of the catalog scale."),
  turn: z.string().min(1).describe("Hash of the logical user turn that requested the upgrade."),
  status: z.enum(["pending", "applied"]).describe("Whether a routed request has used the floor."),
  requestedAt: z.number().int().nonnegative().describe("Epoch milliseconds of the request."),
})
  .strict()
  .describe("Upward-only capability floor stored for one routing session.");

export type AiDecideUpgrade = z.infer<typeof AiDecideUpgradeSchema>;

export const AiDecideAffinitySchema = z
  .object({
    tier: AiDecideTierSchema,
    model: z.string().min(1).describe("Concrete gateway model id reused by the session."),
    reasoningEffort: ReasoningEffortSchema.optional().describe("Reasoning effort reused with it."),
    turn: z.string().min(1).describe("Hash of the logical user turn that last routed."),
    observation: AiDecideObservationSchema.omit({ presented: true }).describe(
      "Decision that chose the model, without the presented context.",
    ),
    updatedAt: z.number().int().nonnegative().describe("Epoch milliseconds of the last reuse."),
  })
  .strict()
  .describe("Sticky AI Decide routing for one session and tier.");

export type AiDecideAffinity = z.infer<typeof AiDecideAffinitySchema>;

export const AiDecidePublicDecisionSchema = AiDecideObservationSchema.omit({
  presented: true,
  explanation: true,
  alternatives: true,
}).describe(
  "AI Decide decision served without authentication: no task context, explanation, or alternatives, which can contain or paraphrase the user's prompt.",
);

export type AiDecidePublicDecision = z.infer<typeof AiDecidePublicDecisionSchema>;

/** Drop the prompt-derived fields from a decision record. */
export function aiDecidePublicDecision(observation: AiDecideObservation): AiDecidePublicDecision {
  const {
    presented: _presented,
    explanation: _explanation,
    alternatives: _alternatives,
    ...rest
  } = observation;
  return AiDecidePublicDecisionSchema.parse(rest);
}

export const AiDecideSessionResponseSchema = z
  .object({
    session: z.string().min(1).describe("Client-supplied routing session identifier."),
    affinities: z.array(AiDecideAffinitySchema).describe("Sticky routing per requested tier."),
    upgrade: AiDecideUpgradeSchema.optional().describe("Capability floor, when one was requested."),
    decisions: z
      .array(AiDecideObservationSchema)
      .describe("Retained decisions for this session, newest first."),
  })
  .strict()
  .describe("AI Decide state for one routing session, scoped to the calling principal.");

export type AiDecideSessionResponse = z.infer<typeof AiDecideSessionResponseSchema>;

/** Drop the prompt-derived fields from every decision a session response carries. */
export function aiDecidePublicSession(session: AiDecideSessionResponse): AiDecideSessionResponse {
  return AiDecideSessionResponseSchema.parse({
    ...session,
    affinities: session.affinities.map((affinity) => ({
      ...affinity,
      observation: aiDecidePublicDecision(affinity.observation),
    })),
    decisions: session.decisions.map(aiDecidePublicDecision),
  });
}
