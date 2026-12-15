/** Upward-only upgrade contracts and safe native step boundaries. */

import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import { z } from "zod";

import type { OpenCodeStoredMessage } from "./messages.ts";

/** Native tool identifier for requesting a stronger model. */
export const AI_DECIDE_UPGRADE_TOOL = "request_model_upgrade";
/** Native user command identifier; does not add a user message or restart work. */
export const AI_DECIDE_UPGRADE_COMMAND = "upgrade-model";

export const CodeUpgradeInputSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(1)
      .max(500)
      .describe("Why the remaining work requires a stronger model."),
  })
  .strict()
  .describe(
    "Request a once-per-turn upward-only model upgrade; in session mode the upgrade persists across later turns.",
  );

export const CodeUpgradeSchema = CodeUpgradeInputSchema.extend({
  turn: z.string().min(1).describe("Original user-turn identity."),
  selector: z.string().min(1).describe("Original virtual selector."),
  source: z.enum(["tool", "command"]).describe("Who requested the upgrade."),
  fromModel: z
    .string()
    .min(1)
    .describe("Canonical model excluded from the upgraded pool, including all profiles."),
  minimumGroup: z
    .enum(["advanced", "frontier"])
    .describe("Minimum catalog capability membership after upgrading."),
  boundaryMessageID: z
    .string()
    .optional()
    .describe("Assistant step that must finish successfully before switching."),
  boundaryCompleted: z
    .boolean()
    .optional()
    .describe(
      "A resolver observed the requesting step finish successfully before native compaction removed it.",
    ),
  status: z
    .enum(["pending", "applied"])
    .describe("Whether a safe resolution has applied the upgrade."),
})
  .strict()
  .describe("Persisted reservation for at most one upgrade in a user turn.");

export type CodeUpgrade = z.infer<typeof CodeUpgradeSchema>;

/** Upgrade only after the requesting assistant's clean terminal step, never a partial retry. */
export function upgradeBoundaryReady(
  upgrade: CodeUpgrade,
  messages: readonly OpenCodeStoredMessage[],
): boolean {
  const assistants = messages.filter((message) => message.type === "assistant");
  const latest = assistants.at(-1);
  if (!latest) {
    return (
      upgrade.boundaryCompleted === true &&
      messages.some((message) => message.type === "compaction" && message.status === "completed")
    );
  }
  if (latest.error || (latest.finish !== "tool-calls" && latest.finish !== "stop")) {
    return false;
  }
  if (
    latest.content.some(
      (part) =>
        part.type === "tool" && part.state.status !== "completed" && part.state.status !== "error",
    )
  ) {
    return false;
  }
  return (
    upgrade.boundaryCompleted === true ||
    upgrade.boundaryMessageID === undefined ||
    assistants.some(
      (message) =>
        message.id === upgrade.boundaryMessageID &&
        !message.error &&
        (message.finish === "tool-calls" || message.finish === "stop"),
    )
  );
}

/** Keep every route and subsequent fallback at or above the reserved capability group. */
export function upgradeAllows(upgrade: CodeUpgrade, endpoint: ServingEndpointSummary): boolean {
  if (endpoint.name === upgrade.fromModel) return false;
  const groups = endpoint.catalog?.tiers;
  return (
    groups?.some(
      ({ tier }) =>
        tier === "frontier" || (upgrade.minimumGroup === "advanced" && tier === "advanced"),
    ) === true
  );
}
