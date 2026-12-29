import type { ActivityItem, ActivityStatus } from "@dbx-tools/ui/react";
import { BrainIcon, ListTreeIcon } from "lucide-react";
import { ToolMarkdown } from "./markdown.tsx";
import { formatChatMetricValue } from "./selected-model-pill.tsx";

/** Native thought content; ordinary progress text never acquires this contract by inference. */
export interface ThoughtSource {
  /** Preserve whether native reasoning or an explicit thinking event supplied the text. */
  variant: "thinking" | "reasoning";
  /** Original Markdown, without paragraph flattening or table extraction. */
  text: string;
  /** Native streaming state, independent of the turn lifecycle. */
  streaming?: boolean;
  /** Explicit native failed/cancelled thought outcome, when the producer supplies one. */
  terminalStatus?: Extract<ActivityStatus, "error" | "cancelled" | "warning">;
  /** Answer text ends the live thought indicator without collapsing the row. */
  answerStarted?: boolean;
}

/** Construct the one thought row used by native reasoning and nested explicit thinking. */
export function thoughtActivityItem(
  id: string,
  source: ThoughtSource,
  status: ActivityStatus,
  expand: boolean | "auto" = "auto",
  durationMs?: number,
  latest = false,
): ActivityItem {
  const active = status === "running" && source.streaming === true && !source.answerStarted;
  const past = source.variant === "thinking" ? "Thought" : "Reasoned";
  const duration =
    durationMs !== undefined && Number.isFinite(durationMs) && durationMs >= 1000
      ? ` for ${formatChatMetricValue("time", durationMs, { durationPrecision: 0 })}`
      : "";
  return {
    id,
    kind: "thought",
    title: active
      ? source.variant === "thinking"
        ? "Thinking"
        : "Reasoning"
      : `${past}${duration}`,
    status: active
      ? "running"
      : (source.terminalStatus ??
        (source.streaming && (status === "error" || status === "cancelled") ? status : "complete")),
    icon:
      source.variant === "thinking" ? (
        <BrainIcon aria-hidden="true" />
      ) : (
        <ListTreeIcon aria-hidden="true" />
      ),
    // Auto disclosure follows the latest thought of a running turn, so reasoning-end
    // events, tool activity, and answer text do not collapse it. A newer thought or
    // turn completion does.
    defaultOpen: expand === true || (expand === "auto" && status === "running" && latest),
    ...(source.text
      ? { renderDetails: () => <ToolMarkdown animate={active}>{source.text}</ToolMarkdown> }
      : {}),
  };
}
