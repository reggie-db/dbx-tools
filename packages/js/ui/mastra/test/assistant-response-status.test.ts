import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement, createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  AssistantResponseSpinner,
  shouldShowAssistantResponseStatus,
} from "../src/react/_assistant-response-status.tsx";
import { AssistantBubble } from "../src/react/bubbles.tsx";
import {
  ChatTranscript,
  latestVisibleAssistantIndexInTurn,
} from "../src/react/chat-transcript.tsx";

describe("AssistantResponseSpinner", () => {
  it("renders a compact accessible spinner without visible status text", () => {
    const html = renderToStaticMarkup(createElement(AssistantResponseSpinner));

    assert.match(html, /role="status"/);
    assert.match(html, /Response in progress/);
    assert.match(html, /animate-spin/);
    assert.doesNotMatch(html, /animate-pulse/);
  });

  it("shows only for the latest active assistant response with visible content", () => {
    assert.equal(shouldShowAssistantResponseStatus(true, "submitted", true), true);
    assert.equal(shouldShowAssistantResponseStatus(true, "streaming", true), true);
    assert.equal(shouldShowAssistantResponseStatus(true, "streaming", false), false);
    assert.equal(shouldShowAssistantResponseStatus(false, "streaming", true), false);
    assert.equal(shouldShowAssistantResponseStatus(true, "finishing", true), false);
    assert.equal(shouldShowAssistantResponseStatus(true, "ready", true), false);
    assert.equal(shouldShowAssistantResponseStatus(true, "error", true), false);
  });

  it("shows only the response spinner instead of final footer controls during streaming", () => {
    const html = renderToStaticMarkup(
      createElement(AssistantBubble, {
        message: {
          id: "assistant-1",
          role: "assistant",
          parts: [{ type: "text", text: "Partial answer" }],
        },
        isLast: true,
        status: "streaming",
        regenerate: () => undefined,
        onExport: () => undefined,
        onExportRawEvents: () => undefined,
        diagnosticDestination: { owner: "mlflow", url: "https://example.com/mlflow/traces/tr-123" },
      }),
    );

    assert.doesNotMatch(html, /aria-label="Copy"|Export message|Retry response|Open MLflow trace/);
    assert.match(html, /Response in progress/);
    assert.doesNotMatch(html, /ml-auto|left-1\/2|-translate-x-1\/2/);
    assert.doesNotMatch(html, /Thinking\.\.\.|animate-pulse/);
  });

  it("hides final model, metrics and actions for every active segment, including finishing", () => {
    for (const status of ["submitted", "streaming", "finishing"] as const) {
      for (const isLast of [false, true]) {
        const html = renderToStaticMarkup(
          createElement(AssistantBubble, {
            message: {
              id: "segment",
              role: "assistant",
              parts: [{ type: "text", text: "Partial answer" }],
            },
            isLast,
            turnActive: true,
            status,
            regenerate: () => undefined,
            onExport: () => undefined,
            onExportRawEvents: () => undefined,
            selectedModelActivity: {
              route: { model: "selected-model", selection: "explicit" },
            },
            showSelectedModel: true,
            metrics: ["tokens"],
          }),
        );
        assert.doesNotMatch(
          html,
          /Export message|Retry response|selected-model-pill|aria-label="Copy"/,
        );
      }
    }
  });

  it("places the selected model left of actions and turn metrics on the right", () => {
    const html = renderToStaticMarkup(
      createElement(AssistantBubble, {
        message: {
          id: "assistant-1",
          role: "assistant",
          metadata: {
            createdAt: "2026-10-31T12:00:00.000Z",
            completedAt: "2026-10-31T12:00:01.000Z",
          },
          parts: [{ type: "text", text: "Hello" }],
        },
        isLast: true,
        status: "ready",
        selectedModelActivity: {
          route: {
            model: "databricks-gpt-6-luna",
            selection: "ai-decide",
            pricing: {
              unit: "per_million_tokens",
              rates: { input: 1, output: 1 },
            },
          },
          usage: {
            model: "databricks-gpt-6-luna",
            selection: "ai-decide",
            usage: { inputTokens: 8, outputTokens: 2, totalTokens: 10 },
            estimatedCostDbu: 0.001,
            estimatedCostUsd: 0.00007,
          },
        },
        showSelectedModel: true,
        metrics: ["time", "usd"],
      }),
    );

    const modelIndex = html.indexOf("GPT 6 Luna");
    const copyIndex = html.indexOf('aria-label="Copy"');
    const timeIndex = html.indexOf("1.0s");
    const usdIndex = html.indexOf("$0.000070");
    assert.ok(modelIndex >= 0 && modelIndex < copyIndex);
    assert.ok(copyIndex < timeIndex && timeIndex < usdIndex);
    assert.doesNotMatch(html, />databricks-gpt-6-luna</);
  });

  it("lets tool-only activity own the spinner without a duplicate footer indicator", () => {
    const html = renderToStaticMarkup(
      createElement(AssistantBubble, {
        message: {
          id: "assistant-1",
          role: "assistant",
          parts: [
            {
              type: "dynamic-tool",
              toolCallId: "tool-1",
              toolName: "lookup_store",
              state: "input-available",
              input: {},
            },
          ],
        },
        isLast: true,
        status: "streaming",
      }),
    );

    assert.equal(
      (html.match(/data-slot="activity-icon"[^>]*data-(?:spinning|pulsing)="true"/g) ?? []).length,
      1,
    );
    assert.doesNotMatch(html, /Response in progress|animate-spin/);
    assert.doesNotMatch(html, /ml-auto|left-1\/2|-translate-x-1\/2/);
  });

  it("keeps finishing status on the visible response before a trailing empty assistant", () => {
    const messages = [
      { id: "user-1", role: "user" as const, parts: [{ type: "text" as const, text: "Hi" }] },
      {
        id: "assistant-1",
        role: "assistant" as const,
        parts: [{ type: "text" as const, text: "Hello" }],
      },
      { id: "assistant-2", role: "assistant" as const, parts: [] },
    ];

    assert.equal(latestVisibleAssistantIndexInTurn(messages, {}), 1);
  });

  it("keeps the waiting spinner in place when stream start adds an empty assistant", () => {
    const user = {
      id: "user-1",
      role: "user" as const,
      parts: [{ type: "text" as const, text: "Hi" }],
    };
    const props: Parameters<typeof ChatTranscript>[0] = {
      controller: {
        scrollRef: createRef<HTMLDivElement>(),
        contentRef: createRef<HTMLDivElement>(),
        isAtBottom: true,
        handleScroll: () => undefined,
        scrollToBottomNow: () => undefined,
        resumeFollow: () => undefined,
      },
      messages: [user],
      status: "streaming",
      activityPresentation: "compact",
      expandReasoning: false,
      error: null,
      suggestions: [],
      emptyState: false,
      followUpQuestions: [],
      showSelectedModel: false,
      metrics: undefined,
      onSelectSuggestion: () => undefined,
      toolEventsByMessage: {},
      regenerate: undefined,
      isLoadingMore: false,
      isLoadingHistory: false,
      onResolveToolApproval: undefined,
      pendingApprovalsByMessage: {},
      onExportMessage: undefined,
      feedbackByMessage: {},
      feedbackModes: [],
      onFeedback: undefined,
      mlflowExperimentUrl: undefined,
      mlflowTracePrefix: undefined,
      diagnosticDestination: undefined,
    };
    const before = renderToStaticMarkup(createElement(ChatTranscript, props));
    const after = renderToStaticMarkup(
      createElement(ChatTranscript, {
        ...props,
        messages: [...props.messages, { id: "assistant-1", role: "assistant", parts: [] }],
      }),
    );

    assert.match(before, /Response in progress/);
    assert.equal((before.match(/animate-spin/g) ?? []).length, 1);
    assert.equal(after, before);
  });

  it("parses adjacent text parts as one Markdown document", () => {
    const html = renderToStaticMarkup(
      createElement(AssistantBubble, {
        message: {
          id: "assistant-1",
          role: "assistant",
          parts: [
            {
              type: "text",
              text: "```java\npublic class Greeting {\n  public String greet(",
            },
            {
              type: "text",
              text: 'String name) { return "Hello " + name; }\n}\n```',
            },
          ],
        },
        isLast: true,
        status: "ready",
      }),
    );

    const codeEnd = html.indexOf("</code></pre>");
    assert.ok(codeEnd > 0);
    assert.ok(html.indexOf("String name") < codeEnd);
    assert.doesNotMatch(html, /<p>String name/);
  });

  it("moves pre-tool commentary into activity instead of joining it to the answer", () => {
    const html = renderToStaticMarkup(
      createElement(AssistantBubble, {
        message: {
          id: "assistant-1",
          role: "assistant",
          parts: [
            { type: "text", text: "I'll search for documents related to a store." },
            {
              type: "dynamic-tool",
              toolCallId: "tool-1",
              toolName: "search_legal_documents",
              state: "output-available",
              input: { query: "store" },
              output: { total: 250 },
            },
            { type: "text", text: '250 documents match "store".' },
          ],
        },
        isLast: true,
        status: "ready",
      }),
    );

    assert.match(html, /250 documents match/);
    assert.doesNotMatch(html, /<p>I&#x27;ll search for documents/);
    assert.doesNotMatch(html, /store\.250 documents match/);
  });
});
