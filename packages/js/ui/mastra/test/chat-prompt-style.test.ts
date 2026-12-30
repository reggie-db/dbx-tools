import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UIMessage } from "ai";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { UserBubble } from "../src/react/bubbles.tsx";
import { ChatView } from "../src/react/chat-view.tsx";
import { SuggestionPills } from "../src/react/suggestion-pills.tsx";

describe("chat prompt typography", () => {
  it("preserves the native grouped-input slot for the composer focus indicator", () => {
    const html = renderToStaticMarkup(
      createElement(ChatView, {
        messages: [],
        status: "ready",
        sendMessage: () => undefined,
      }),
    );
    assert.match(html, /<textarea[^>]*data-slot="input-group-control"/);
    assert.match(html, /<textarea[^>]*class="[^"]*aui-composer-input/);
    assert.doesNotMatch(html, /data-slot="aui_composer-input"/);
  });

  it("renders the development workspace independently of the model picker", () => {
    const html = renderToStaticMarkup(
      createElement(ChatView, {
        messages: [],
        status: "ready",
        sendMessage: () => undefined,
        workspaceLabel: "RACETRAC-DEV",
      }),
    );

    assert.match(html, /data-slot="workspace-indicator"/);
    assert.match(html, /aria-label="Development workspace: RACETRAC-DEV"/);
    assert.match(html, />RACETRAC-DEV</);
    assert.doesNotMatch(html, /model-selector/);
  });

  it("hides the workspace badge in a narrow composer only when the model menu names it", () => {
    const badge = (models?: { name: string }[]) =>
      renderToStaticMarkup(
        createElement(ChatView, {
          messages: [],
          status: "ready",
          sendMessage: () => undefined,
          workspaceLabel: "RACETRAC-DEV",
          onModelChange: () => undefined,
          models,
        }),
      ).match(/<[^>]*data-slot="workspace-indicator"[^>]*>/)?.[0] ?? "";

    assert.match(badge([{ name: "test-model" }]), /@max-sm:hidden/);
    assert.doesNotMatch(badge(), /@max-sm:hidden/);
  });

  it("omits the development workspace when no workspace or profile is available", () => {
    const html = renderToStaticMarkup(
      createElement(ChatView, {
        messages: [],
        status: "ready",
        sendMessage: () => undefined,
      }),
    );

    assert.doesNotMatch(html, /workspace-indicator|Development workspace/);
  });

  it("keeps suggestions and their selected user messages at the same text size", () => {
    const question = "Which transformations are easiest to migrate?";
    const suggestionHtml = renderToStaticMarkup(
      createElement(SuggestionPills, {
        questions: [question],
        onSelect: () => undefined,
      }),
    );
    const message: UIMessage = {
      id: "user-1",
      role: "user",
      parts: [{ type: "text", text: question }],
    };
    const messageHtml = renderToStaticMarkup(createElement(UserBubble, { message }));

    for (const html of [suggestionHtml, messageHtml]) {
      assert.match(html, /text-sm/);
      assert.match(html, /leading-snug/);
      assert.match(html, /sm:leading-normal/);
    }
    assert.doesNotMatch(suggestionHtml, /text-xs/);
    assert.match(suggestionHtml, /rounded-lg/);
    assert.match(suggestionHtml, /bg-muted/);
    assert.match(suggestionHtml, /border-0/);
    assert.match(suggestionHtml, /text-primary/);
    assert.doesNotMatch(suggestionHtml, /rounded-2xl/);
  });
});
