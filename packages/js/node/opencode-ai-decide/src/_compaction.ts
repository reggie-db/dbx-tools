/** Context headroom for failover. OpenCode 2.4.5 exposes usage and limits but not its buffer or prompt estimate. */

import type { Model } from "@opencode/plugin";

import type { OpenCodeStoredMessage } from "./messages.ts";

const BUFFER_RATIO = 0.15;
const MIN_BUFFER_TOKENS = 16_000;

/** Default automatic compaction starts at this size, including equality. */
export function compactionThreshold(limit: Model.Info["limit"]): number {
  const window =
    limit.input && limit.context
      ? Math.min(limit.input, limit.context)
      : limit.input || limit.context;
  if (window <= 0) return Number.POSITIVE_INFINITY;
  const floor = window >= 2 * MIN_BUFFER_TOKENS ? MIN_BUFFER_TOKENS : 0;
  return window - Math.max(Math.floor(window * BUFFER_RATIO), floor);
}

/** Estimate retained content back to the latest usable provider measurement or checkpoint. */
export function sessionTokens(
  messages: readonly OpenCodeStoredMessage[],
  providerID: string,
): number {
  let tail = 0;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]!;
    switch (message.type) {
      case "compaction":
        if (message.status !== "completed") break;
        // The host skips auto-compaction immediately after a checkpoint or native replacement.
        if (index === messages.length - 1 || message.native?.messages !== undefined) return 0;
        return tail + estimate(message.summary);
      case "assistant": {
        const usage =
          !message.error && message.tokens && message.model.providerID === providerID
            ? message.tokens
            : undefined;
        const measuredInput = usage ? usage.input + usage.cache.read + usage.cache.write : 0;
        // Tool results arrive after the step's usage report. The call and assistant output
        // are already included, so count them only for steps without a usable measurement.
        for (const part of message.content) {
          if (part.type !== "tool") {
            if (!measuredInput) {
              tail += estimate(part.text);
            }
            continue;
          }
          if (!measuredInput) {
            tail += estimate(part.name + JSON.stringify(part.state.input));
          }
          const { state } = part;
          if (state.status === "error") tail += estimate(state.error.message);
          if (state.status === "completed" || state.status === "error") {
            for (const item of state.content ?? []) {
              tail += item.type === "text" ? estimate(item.text) : mediaTokens(item.mime);
            }
          }
        }
        if (usage && measuredInput > 0) {
          return measuredInput + usage.output + usage.reasoning + tail;
        }
        break;
      }
      case "shell":
        tail += estimate(message.command) + estimate(message.output?.output ?? "");
        break;
      case "user":
        for (const file of message.files ?? []) tail += mediaTokens(file.mime);
        tail += estimate(message.text);
        break;
      case "synthetic":
      case "system":
      case "skill":
        tail += estimate(message.text);
        break;
    }
  }
  return tail;
}

function estimate(text: string): number {
  return Math.round(text.length / 4);
}

function mediaTokens(mime: string): number {
  if (mime.startsWith("image/")) return 1_500;
  return mime === "application/pdf" ? 2_000 : 0;
}
