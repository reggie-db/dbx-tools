import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { RATE_LIMITED_TEXT } from "@dbx-tools/shared-mastra";
import type { UIMessage } from "ai";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatView } from "../src/react/chat-view.tsx";
import { turnFailureText, withTurnFailure } from "../src/support/turn-failure.ts";

const response = (...parts: unknown[]) =>
  ({ id: "a", role: "assistant", parts }) as unknown as UIMessage;

describe("failed turns", () => {
  it("reads Mastra's saved error part without exposing the provider error", () => {
    const rateLimited = response({ type: "error", error: { statusCode: 429, message: "secret" } });
    const failed = response({ type: "error", error: { message: "secret" } });

    assert.equal(turnFailureText(rateLimited), RATE_LIMITED_TEXT);
    assert.equal(turnFailureText(failed), "The response could not be completed.");
    assert.equal(turnFailureText(response({ type: "text", text: "done" })), undefined);
  });

  it("marks a response the browser saw fail only once", () => {
    const marked = withTurnFailure(response(), new Error(RATE_LIMITED_TEXT));

    assert.equal(turnFailureText(marked), RATE_LIMITED_TEXT);
    assert.equal(withTurnFailure(marked, new Error("other")), marked);
  });

  it("shows a reloaded failed turn as failed and offers Retry", () => {
    const html = renderToStaticMarkup(
      createElement(ChatView, {
        messages: [
          { id: "u", role: "user", parts: [{ type: "text", text: "Build a deck" }] },
          response(
            {
              type: "tool-read",
              toolCallId: "t",
              state: "output-available",
              input: {},
              output: {},
            },
            { type: "error", error: { statusCode: 429, message: "secret" } },
          ),
        ],
        status: "ready",
        error: null,
        sendMessage: () => undefined,
        showComposer: false,
        regenerate: () => undefined,
      }),
    );

    assert.match(html, /Something went wrong/);
    assert.match(html, /model rate limit was reached/);
    assert.match(html, /aria-label="Retry response"/);
    assert.doesNotMatch(html, /secret/);
  });
});
