import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ChatView } from "../src/react/chat-view.tsx";

const renderEmptyChat = (emptyState: false | ReturnType<typeof createElement>) =>
  renderToStaticMarkup(
    createElement(ChatView, {
      messages: [],
      status: "ready",
      sendMessage: () => undefined,
      suggestions: ["Review the forecast"],
      emptyState,
      threadPlacement: "disabled",
    }),
  );

describe("ChatView empty state", () => {
  it("only shows a transcript scrollbar when content overflows", () => {
    const html = renderEmptyChat(false);
    assert.match(html, /overflow-y-auto/);
    assert.doesNotMatch(html, /overflow-y-scroll/);
  });

  it("can omit the welcome while retaining starter suggestions", () => {
    const html = renderEmptyChat(false);
    assert.doesNotMatch(html, /Start a conversation/);
    assert.match(html, /Review the forecast/);
  });

  it("accepts host-owned empty transcript content", () => {
    const html = renderEmptyChat(createElement("div", null, "Host welcome"));
    assert.match(html, /Host welcome/);
    assert.doesNotMatch(html, /Start a conversation/);
  });
});
