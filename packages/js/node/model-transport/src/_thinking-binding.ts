/**
 * Replay Claude thinking after the request around it changed.
 *
 * Newer Claude models bind each thinking block to the conversation and tool list
 * it was created with, and reject a replayed block with HTTP 400 when either
 * changes. An agent that loads a tool between steps changes the tool list, so
 * requests ask Anthropic to drop blocks that no longer match.
 *
 * Measured against Databricks endpoints: every tested Claude accepts the setting
 * beside adaptive or budgeted thinking. Some reject it without a thinking type,
 * so a request without one gets it only after a block was rejected.
 *
 * @module
 */

import { isRecord, parseRecord } from "@dbx-tools/shared-core";

const BETA_HEADER = "anthropic-beta";
const BINDING_BETA = "thinking-binding-controls-2026-08-01";
const DROP_MISMATCHED = { prefix_mismatch_behavior: "drop_block" } as const;
const MISMATCH_PATTERN = /invalid `?signature`? in `?thinking`? block/i;

type Fetch = (input: string | URL | Request, init?: RequestInit) => Promise<Response>;

/** Fetch for Anthropic Messages that drops replayed thinking the model can't verify. */
export function thinkingBindingFetch(fetcher: Fetch): Fetch {
  return async (input, init) => {
    const body = typeof init?.body === "string" ? parseRecord(init.body) : undefined;
    if (!init || !body || !replaysThinking(body)) return fetcher(input, init);
    const thinking = isRecord(body.thinking) ? body.thinking : undefined;
    if (thinking?.type === "disabled" || thinking?.block_binding !== undefined) {
      return fetcher(input, init);
    }
    const bound = (): RequestInit => {
      const headers = new Headers(init.headers);
      headers.append(BETA_HEADER, BINDING_BETA);
      return {
        ...init,
        headers,
        body: JSON.stringify({
          ...body,
          thinking: { ...thinking, block_binding: DROP_MISMATCHED },
        }),
      };
    };
    if (thinking?.type === "adaptive" || thinking?.type === "enabled") {
      return fetcher(input, bound());
    }
    const response = await fetcher(input, init);
    if (response.status !== 400 || !MISMATCH_PATTERN.test(await response.clone().text())) {
      return response;
    }
    return fetcher(input, bound());
  };
}

/** Whether an earlier assistant turn carries thinking the model would verify. */
function replaysThinking(body: Readonly<Record<string, unknown>>): boolean {
  return (
    Array.isArray(body.messages) &&
    body.messages.some(
      (message) =>
        isRecord(message) &&
        Array.isArray(message.content) &&
        message.content.some(
          (block) =>
            isRecord(block) && (block.type === "thinking" || block.type === "redacted_thinking"),
        ),
    )
  );
}
