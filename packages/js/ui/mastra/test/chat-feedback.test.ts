import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MastraFeedbackRequestSchema } from "@dbx-tools/shared-mastra";
import type { UIMessage } from "ai";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  genieFeedbackTarget,
  messageFeedbackDestinations,
  mlflowTraceUrl,
  useChatFeedback,
} from "../src/react/chat-feedback.ts";
import { FeedbackControls } from "../src/react/feedback-controls.tsx";
import { MastraPluginClient } from "../src/support/mastra-client.ts";

const genieMessage: UIMessage = {
  id: "assistant-1",
  role: "assistant",
  parts: [
    {
      type: "dynamic-tool",
      toolCallId: "tool-1",
      toolName: "ask_genie",
      state: "output-available",
      input: { question: "What were sales?" },
      output: {
        message: {
          id: "message-1",
          message_id: "message-1",
          conversation_id: "conversation-1",
          space_id: "space-1",
          content: "What were sales?",
          status: "COMPLETED",
        },
      },
    },
  ],
};

function captureFeedback(
  feedbackByMessage: Parameters<typeof useChatFeedback>[0]["feedbackByMessage"] = {},
  feedbackModes: Parameters<typeof useChatFeedback>[0]["feedbackModes"] = ["genie", "mlflow"],
) {
  const submissions: Parameters<MastraPluginClient["feedback"]>[0][] = [];
  const mastraClient = new MastraPluginClient({
    basePath: "/api/mastra",
    defaultAgent: "support",
    agents: ["support"],
  });
  mastraClient.feedback = async (input) => {
    submissions.push(MastraFeedbackRequestSchema.parse(input));
    return { ok: true };
  };
  let submit!: ReturnType<typeof useChatFeedback>;
  function Probe() {
    submit = useChatFeedback({
      activeKey: "thread-1",
      feedbackByMessage,
      feedbackModes,
      mastraClient,
      updateSession: () => undefined,
    });
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  return { submit, submissions };
}

describe("feedback controls", () => {
  it("shows written feedback without requiring a prior rating or original request", () => {
    const html = renderToStaticMarkup(
      createElement(FeedbackControls, {
        onSubmit: () => undefined,
      }),
    );
    assert.match(html, /Good response/);
    assert.match(html, /Bad response/);
    assert.match(html, /aria-label="Leave written feedback"/);
    assert.doesNotMatch(html, /Rate the response first|\sdisabled(?:=|[ >])/);
  });

  it("keeps written feedback available after either rating", () => {
    for (const value of ["up", "down"] as const) {
      const html = renderToStaticMarkup(
        createElement(FeedbackControls, {
          value,
          onSubmit: () => undefined,
        }),
      );
      assert.match(html, /aria-label="Leave written feedback"/);
      assert.doesNotMatch(html, /\sdisabled(?:=|[ >])/);
    }
  });
});

describe("feedback submission", () => {
  it("sends traced Genie feedback to MLflow and Genie", async () => {
    const traceId = `tr-${"a".repeat(32)}`;
    const { submit, submissions } = captureFeedback({ [genieMessage.id]: { traceId } });
    await submit(genieMessage, { value: "up", comment: "great" });
    assert.deepEqual(submissions, [
      {
        mode: "mlflow",
        traceId,
        value: true,
        comment: "great",
      },
      {
        mode: "genie",
        spaceId: "space-1",
        conversationId: "conversation-1",
        messageId: "message-1",
        rating: "POSITIVE",
        comment: "great",
      },
    ]);
  });

  it("sends traced Genie feedback only to the available destination", async () => {
    const traceId = `tr-${"a".repeat(32)}`;

    const genieOnly = captureFeedback({ [genieMessage.id]: { traceId } }, ["genie"]);
    await genieOnly.submit(genieMessage, { value: "up" });
    assert.deepEqual(genieOnly.submissions, [
      {
        mode: "genie",
        spaceId: "space-1",
        conversationId: "conversation-1",
        messageId: "message-1",
        rating: "POSITIVE",
      },
    ]);

    const mlflowOnly = captureFeedback({ [genieMessage.id]: { traceId } }, ["mlflow"]);
    await mlflowOnly.submit(genieMessage, { value: "up" });
    assert.deepEqual(mlflowOnly.submissions, [{ mode: "mlflow", traceId, value: true }]);

    const unavailable = captureFeedback({ [genieMessage.id]: { traceId } }, []);
    await unavailable.submit(genieMessage, { value: "up" });
    assert.deepEqual(unavailable.submissions, []);
  });

  it("sends comment-only direct Genie feedback with a neutral rating", async () => {
    const { submit, submissions } = captureFeedback();
    await submit(genieMessage, { comment: "Please include the date range." });
    assert.deepEqual(submissions, [
      {
        mode: "genie",
        spaceId: "space-1",
        conversationId: "conversation-1",
        messageId: "message-1",
        rating: "NONE",
        comment: "Please include the date range.",
      },
    ]);
  });

  it("preserves either existing Genie vote when adding a comment", async () => {
    for (const value of ["up", "down"] as const) {
      const { submit, submissions } = captureFeedback({ [genieMessage.id]: { value } });
      await submit(genieMessage, { comment: "More detail." });
      assert.equal(submissions.length, 1);
      const [submission] = submissions;
      assert.ok(submission?.mode === "genie");
      assert.equal(submission.rating, value === "up" ? "POSITIVE" : "NEGATIVE");
    }
  });

  it("submits an explicit vote instead of the previous Genie vote", async () => {
    const { submit, submissions } = captureFeedback({ [genieMessage.id]: { value: "up" } });
    await submit(genieMessage, { value: "down" });
    assert.deepEqual(submissions, [
      {
        mode: "genie",
        spaceId: "space-1",
        conversationId: "conversation-1",
        messageId: "message-1",
        rating: "NEGATIVE",
      },
    ]);
  });

  it("sends comment-only MLflow feedback without manufacturing a vote", async () => {
    const traceId = `tr-${"a".repeat(32)}`;
    const message: UIMessage = { id: "answer", role: "assistant", parts: [] };
    const { submit, submissions } = captureFeedback({ [message.id]: { traceId } });
    await submit(message, { comment: "More detail." });
    assert.deepEqual(submissions, [{ mode: "mlflow", traceId, comment: "More detail." }]);
  });
});

describe("Genie Agent feedback target", () => {
  it("recovers the latest ask_genie message identity", () => {
    assert.deepEqual(genieFeedbackTarget(genieMessage), {
      spaceId: "space-1",
      conversationId: "conversation-1",
      messageId: "message-1",
    });
  });

  it("routes traced Genie results to MLflow and Genie", () => {
    assert.deepEqual(
      messageFeedbackDestinations(
        genieMessage,
        ["genie", "mlflow"],
        "tr-0123456789abcdef0123456789abcdef",
      ),
      [
        { mode: "mlflow", traceId: "tr-0123456789abcdef0123456789abcdef" },
        {
          mode: "genie",
          spaceId: "space-1",
          conversationId: "conversation-1",
          messageId: "message-1",
        },
      ],
    );
  });

  it("routes direct Genie responses only to Genie", () => {
    assert.deepEqual(messageFeedbackDestinations(genieMessage, ["genie"]), [
      {
        mode: "genie",
        spaceId: "space-1",
        conversationId: "conversation-1",
        messageId: "message-1",
      },
    ]);
  });

  it("routes ordinary traced responses to MLflow", () => {
    const message: UIMessage = {
      id: "assistant-2",
      role: "assistant",
      parts: [{ type: "text", text: "Answer" }],
    };

    assert.deepEqual(
      messageFeedbackDestinations(
        message,
        ["genie", "mlflow"],
        "tr-0123456789abcdef0123456789abcdef",
      ),
      [{ mode: "mlflow", traceId: "tr-0123456789abcdef0123456789abcdef" }],
    );
    assert.deepEqual(messageFeedbackDestinations(message, ["genie"]), []);
  });

  it("links the debug action to the captured trace", () => {
    assert.equal(
      mlflowTraceUrl(
        "https://fevm-reggie-pierce-aws.cloud.databricks.com/ml/experiments/3223948959631242?o=7474652124440999&compareRunsMode=TRACES#history",
        "tr-8156ad2745bba108216846a69549cf7e",
        "reggie_pierce_aws_catalog.mlflow_traces.demo",
      ),
      "https://fevm-reggie-pierce-aws.cloud.databricks.com/ml/experiments/3223948959631242/traces?o=7474652124440999&selectedEvaluationId=tr-8156ad2745bba108216846a69549cf7e&traceId=trace%3A%2Freggie_pierce_aws_catalog.mlflow_traces.demo%2F8156ad2745bba108216846a69549cf7e",
    );
    assert.equal(mlflowTraceUrl("https://workspace.example.com/ml/experiments/123"), undefined);
  });
});
