import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UIMessage } from "ai";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { AssistantBubble } from "../src/react/bubbles.tsx";

describe("thoughts disclosure", () => {
  it("keeps completed reasoning in the collapsed activity tree", () => {
    const message = {
      id: "assistant-1",
      role: "assistant",
      parts: [{ type: "reasoning", text: "Checking the available evidence." }],
    } as UIMessage;

    const html = renderToStaticMarkup(
      createElement(AssistantBubble, {
        message,
        isLast: false,
        status: "ready",
      }),
    );

    assert.match(html, /aria-label="Expand all activity details"/);
    assert.match(html, /aria-expanded="false"/);
    assert.match(html, /lucide-chevron-down/);
    assert.doesNotMatch(html, /1 thought/);
    assert.doesNotMatch(html, /Checking the available evidence/);
    assert.doesNotMatch(html, /border-l-2/);
    assert.doesNotMatch(html, />Request</);
    assert.doesNotMatch(html, />Response</);
  });

  it("compacts a continuation to the same gap used between activity pills", () => {
    const message = {
      id: "assistant-2",
      role: "assistant",
      parts: [{ type: "reasoning", text: "Comparing the two results." }],
    } as UIMessage;

    const html = renderToStaticMarkup(
      createElement(AssistantBubble, {
        message,
        isLast: false,
        status: "ready",
        continuation: true,
      }),
    );

    assert.match(html, /-mt-1\.5/);
  });
});
