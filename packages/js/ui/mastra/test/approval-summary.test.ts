import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { MASTRA_ROUTES } from "@dbx-tools/shared-mastra";
import type { UIMessage } from "ai";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  approvalDisplayText,
  AssistantBubble,
  assistantTurnAnswerStarts,
} from "../src/react/bubbles.tsx";
import { MastraPluginClient } from "../src/support/mastra-client.ts";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("approval explanation", () => {
  it("offers only Continue for a credential suspension", () => {
    const message = {
      id: "answer",
      role: "assistant",
      parts: [
        {
          type: "data-tool-call-suspended",
          data: {
            runId: "r",
            toolCallId: "call",
            toolName: "lookup",
            suspendPayload: { reason: "reauth-required", trigger: "expiring" },
          },
        },
      ],
    } as UIMessage;
    const markup = renderToStaticMarkup(
      createElement(AssistantBubble, { message, isLast: true, status: "ready" }),
    );
    assert.match(markup, />Continue</);
    assert.doesNotMatch(markup, /Approve|Deny|Decline|Approval needed/);
  });

  it("uses component-provided copy without generating text, and keeps raw details collapsed", () => {
    const message = {
      id: "answer",
      role: "assistant",
      parts: [
        {
          type: "data-tool-call-approval",
          data: {
            runId: "run",
            toolCallId: "call",
            toolName: "deck_publish",
            summary: "Publish the deck for the team to view.",
            args: { deckId: "q4", mode: "public" },
          },
        },
      ],
    } as UIMessage;
    const markup = renderToStaticMarkup(
      createElement(AssistantBubble, {
        message,
        isLast: true,
        status: "ready",
        summarizeApproval: async () => {
          throw new Error("Not needed for supplied copy.");
        },
      }),
    );
    assert.match(markup, /<span>Approval needed: Deck Publish<\/span>/);
    assert.match(
      markup,
      /<p class="[^"]*text-sm[^"]*text-muted-foreground[^"]*">Publish the deck for the team to view\.<\/p>/,
    );
    assert.doesNotMatch(markup, /Approval needed: Publish/);
    assert.match(markup, /Request details/);
    assert.doesNotMatch(markup, /deckId|&quot;mode&quot;/);
    assert.match(markup, /Approve/);
  });

  it("shows one compact loading line and no decision controls before an explanation resolves", () => {
    const message = {
      id: "answer",
      role: "assistant",
      parts: [
        {
          type: "data-tool-call-approval",
          data: {
            runId: "run",
            toolCallId: "call",
            toolName: "deck_publish",
            args: { deckId: "q4", mode: "public" },
          },
        },
      ],
    } as UIMessage;
    const markup = renderToStaticMarkup(
      createElement(AssistantBubble, {
        message,
        isLast: true,
        status: "ready",
        summarizeApproval: () => new Promise<string>(() => undefined),
      }),
    );
    assert.match(markup, /aria-busy="true"/);
    assert.match(markup, /Loading approval description/);
    assert.match(markup, /<span>Approval needed: Deck Publish<\/span>/);
    assert.doesNotMatch(markup, /<p class="mt-2 text-sm leading-relaxed/);
    assert.doesNotMatch(markup, /Preparing|Request details|>Approve<|>Deny</);
  });

  it("shows the tool name and arguments when no description is available", () => {
    const message = {
      id: "answer",
      role: "assistant",
      parts: [
        {
          type: "data-tool-call-approval",
          data: {
            toolCallId: "call",
            toolName: "deck_publish",
            args: { id: "quarterly-results" },
          },
        },
      ],
    } as UIMessage;
    const markup = renderToStaticMarkup(
      createElement(AssistantBubble, { message, isLast: true, status: "ready" }),
    );
    assert.match(markup, /Deck Publish/);
    assert.match(markup, /quarterly-results/);
    assert.match(markup, /aria-busy="false"/);
    assert.match(markup, /Request details/);
    assert.match(markup, />Approve</);
    assert.doesNotMatch(markup, /Loading approval description|Preparing/);
  });

  it("recognizes only explicit approval copy, not incidental request descriptions", () => {
    assert.equal(
      approvalDisplayText({ approvalMessage: "Share this report with the owner." }),
      "Share this report with the owner.",
    );
    assert.equal(
      approvalDisplayText({ description: "Machine-readable input description." }),
      undefined,
    );
    assert.equal(approvalDisplayText({ id: "report", rows: 20 }), undefined);
  });

  it("calls the plugin-owned model summary route with the original input", async () => {
    let request: Request | undefined;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof originalFetch>) => {
        request = new Request(new URL(String(input), "http://localhost"), init);
        return Response.json({ summary: "Publish the Q4 deck to the team." });
      },
    });
    const client = new MastraPluginClient({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
    });
    const summary = await client.summarizeApproval({
      toolName: "deck_publish",
      input: { deckId: "q4" },
    });
    assert.equal(summary, "Publish the Q4 deck to the team.");
    assert.equal(new URL(request!.url).pathname, `/api/mastra${MASTRA_ROUTES.approvalSummary}`);
    assert.deepEqual(await request!.json(), {
      toolName: "deck_publish",
      input: { deckId: "q4" },
    });
  });
});

describe("turn commentary across message segments", () => {
  it("keeps pre-tool text out of the answer without guessing from its wording", () => {
    const messages: UIMessage[] = [
      { id: "user", role: "user", parts: [{ type: "text", text: "Summarize the deck" }] },
      {
        id: "opening",
        role: "assistant",
        parts: [{ type: "text", text: "I'll look up the deck and pull its content." }],
      },
      {
        id: "tool",
        role: "assistant",
        parts: [
          {
            type: "dynamic-tool",
            toolCallId: "deck-1",
            toolName: "slides_deck_get_info",
            input: { deckId: "deck-1" },
            output: { slides: 48 },
            state: "output-available",
          },
          { type: "text", text: "The deck has 48 slides." },
        ],
      },
    ];
    const starts = assistantTurnAnswerStarts(messages);
    assert.equal(starts.get("opening"), 1);
    assert.equal(starts.get("tool"), 1);
    const opening = renderToStaticMarkup(
      createElement(AssistantBubble, {
        message: messages[1]!,
        isLast: false,
        status: "ready",
        answerStartIndex: starts.get("opening"),
      }),
    );
    assert.doesNotMatch(opening, /I'll look up the deck/);
    const answer = renderToStaticMarkup(
      createElement(AssistantBubble, {
        message: messages[2]!,
        isLast: true,
        status: "ready",
        answerStartIndex: starts.get("tool"),
      }),
    );
    assert.match(answer, /The deck has 48 slides/);
  });
});
