import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MLFLOW_TRACE_PART_TYPE } from "@dbx-tools/shared-mastra";
import type { UIMessage } from "ai";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AssistantBubble } from "../src/react/bubbles.tsx";
import { traceFeedbackFromMessages } from "../src/react/chat-history.ts";
import { ChatView } from "../src/react/chat-view.tsx";
import { useMastraChat } from "../src/react/mastra-chat.tsx";

const traceId = `tr-${"b".repeat(32)}`;
const message: UIMessage = {
  id: "answer",
  role: "assistant",
  parts: [
    { type: "text", text: "The answer." },
    { type: MLFLOW_TRACE_PART_TYPE, data: { traceId } },
  ],
};

describe("chat diagnostic navigation", () => {
  it("publishes diagnostic state even when feedback controls are disabled", () => {
    for (const genieSpace of [undefined, "sales"]) {
      let result: ReturnType<typeof useMastraChat> | undefined;
      function Driver() {
        result = useMastraChat({ enableFeedback: false, enableThreads: false, genieSpace });
        return null;
      }
      renderToStaticMarkup(createElement(Driver));
      assert.deepEqual(result?.diagnosticDestination, {
        owner: genieSpace ? "genie" : "mlflow",
        url: null,
      });
      assert.deepEqual(result?.feedbackByMessage, {});
      assert.equal(result?.onFeedback, undefined);
    }
  });

  it("restores exact trace identity, ignoring legacy, malformed, and user metadata", () => {
    assert.deepEqual(
      traceFeedbackFromMessages([
        message,
        { ...message, id: "legacy", parts: [{ type: "text", text: "old answer" }] },
        { ...message, id: "forged-user", role: "user" },
        {
          ...message,
          id: "malformed",
          parts: [{ type: MLFLOW_TRACE_PART_TYPE, data: { traceId: "invalid" } }],
        },
        {
          ...message,
          id: "sensitive",
          parts: [{ type: MLFLOW_TRACE_PART_TYPE, data: { traceId, token: "private" } }],
        },
      ]),
      { answer: { traceId } },
    );
    const nativeMessage = {
      ...message,
      id: "native",
      parts: message.parts.map((part) => ({ ...part, createdAt: 1 })),
    };
    assert.deepEqual(traceFeedbackFromMessages([nativeMessage]), { native: { traceId } });
  });

  it("renders one owner-named accessible external action, never metadata as text", () => {
    for (const owner of ["genie", "mlflow"] as const) {
      const label = owner === "genie" ? "Open Genie conversation" : "Open MLflow trace";
      const url = `https://workspace.example.com/${owner}/exact`;
      const html = renderToStaticMarkup(
        createElement(AssistantBubble, {
          message,
          isLast: false,
          status: "ready",
          diagnosticDestination: { owner, url },
        }),
      );
      assert.match(html, new RegExp(`aria-label="${label}"`));
      assert.equal(html.match(/target="_blank"/g)?.length, 1);
      assert.ok(html.includes(`href="${url}"`));
      assert.match(html, /rel="noreferrer noopener"/);
      assert.ok(!html.includes(traceId));
      assert.ok(html.includes("The answer."));
    }
    const unavailable = renderToStaticMarkup(
      createElement(AssistantBubble, {
        message,
        isLast: false,
        status: "ready",
        diagnosticDestination: { owner: "genie", url: null },
      }),
    );
    assert.doesNotMatch(unavailable, /Open Genie|Open MLflow|target="_blank"/);
  });

  it("keeps direct Genie history off MLflow and restores Mastra trace history links", () => {
    const render = (owner: "mlflow" | "genie", url: string | null) =>
      renderToStaticMarkup(
        createElement(ChatView, {
          messages: [message],
          status: "ready",
          sendMessage: () => undefined,
          showComposer: false,
          diagnosticDestination: { owner, url },
          feedbackByMessage: traceFeedbackFromMessages([message]),
          mlflowExperimentUrl: "https://workspace.example.com/ml/experiments/123",
        }),
      );
    const genie = render("genie", "https://workspace.example.com/genie/conversation");
    assert.match(genie, /Open Genie conversation/);
    assert.doesNotMatch(genie, /Open MLflow trace/);
    assert.doesNotMatch(render("genie", null), /Open MLflow trace|Open Genie conversation/);
    const mastra = render("mlflow", null);
    assert.match(mastra, /Open MLflow trace/);
    assert.ok(mastra.includes(traceId));
  });
});
