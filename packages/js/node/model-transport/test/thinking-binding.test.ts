import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { thinkingBindingFetch } from "../src/_thinking-binding.ts";

const REJECTED = JSON.stringify({
  message: "messages.1.content.0: Invalid `signature` in `thinking` block.",
});
const REPLAY = [
  { role: "user", content: "Hi" },
  { role: "assistant", content: [{ type: "thinking", thinking: "", signature: "s" }] },
];
const BINDING = { prefix_mismatch_behavior: "drop_block" };

/** Send one body and record every upstream request; `reject` fails unbound replays. */
async function send(body: Record<string, unknown>, reject?: string) {
  const sent: Array<{ thinking: unknown; beta: string | null }> = [];
  const response = await thinkingBindingFetch(async (_input, init) => {
    const { thinking } = JSON.parse(init!.body as string) as {
      thinking?: { block_binding?: unknown };
    };
    sent.push({ thinking, beta: new Headers(init!.headers).get("anthropic-beta") });
    return reject && !thinking?.block_binding
      ? new Response(reject, { status: 400 })
      : new Response("ok");
  })("https://example.com/v1/messages", {
    method: "POST",
    headers: { "anthropic-beta": "other" },
    body: JSON.stringify(body),
  });
  return { sent, status: response.status, text: await response.text() };
}

describe("thinkingBindingFetch", () => {
  it("drops mismatched blocks when thinking is on, keeping other betas", async () => {
    for (const thinking of [{ type: "adaptive" }, { type: "enabled", budget_tokens: 1024 }]) {
      const { sent } = await send({ thinking, messages: REPLAY });
      assert.deepEqual(sent, [
        {
          thinking: { ...thinking, block_binding: BINDING },
          beta: "other, thinking-binding-controls-2026-08-01",
        },
      ]);
    }
  });

  it("asks for it only after a rejection when the request names no thinking type", async () => {
    const accepted = await send({ messages: REPLAY });
    assert.deepEqual(accepted.sent, [{ thinking: undefined, beta: "other" }]);
    const rejected = await send({ messages: REPLAY }, REJECTED);
    assert.equal(rejected.status, 200);
    assert.deepEqual(
      rejected.sent.map(({ thinking }) => thinking),
      [undefined, { block_binding: BINDING }],
    );
  });

  it("returns other errors unread and leaves other requests alone", async () => {
    const other = await send({ messages: REPLAY }, "bad request");
    assert.deepEqual([other.status, other.text, other.sent.length], [400, "bad request", 1]);
    for (const body of [
      { thinking: { type: "adaptive" }, messages: [{ role: "user", content: "Hi" }] },
      { thinking: { type: "disabled" }, messages: REPLAY },
      { thinking: { type: "adaptive", block_binding: { a: 1 } }, messages: REPLAY },
    ]) {
      const { sent } = await send(body);
      assert.deepEqual(sent, [{ thinking: body.thinking, beta: "other" }]);
    }
  });
});
