import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  FeedbackModeOptionSchema,
  MastraFeedbackRequestSchema,
  DiagnosticDestinationSchema,
  GenieDiagnosticResponseSchema,
  GenieDiagnosticRequestSchema,
  MlflowTracePartSchema,
  MLFLOW_TRACE_PART_TYPE,
} from "../src/feedback.ts";
import { genieRoutePath, MASTRA_ROUTES } from "../src/routes.ts";

describe("Mastra feedback contracts", () => {
  it("validates strict authorized destinations and persistent trace parts", () => {
    const data = { traceId: `tr-${"a".repeat(32)}` };
    assert.deepEqual(MlflowTracePartSchema.parse({ type: MLFLOW_TRACE_PART_TYPE, data }), {
      type: MLFLOW_TRACE_PART_TYPE,
      data,
    });
    assert.deepEqual(GenieDiagnosticResponseSchema.parse({ url: null }), { url: null });
    assert.deepEqual(GenieDiagnosticRequestSchema.parse({ conversationId: " chat-1 " }), {
      conversationId: "chat-1",
    });
    for (const traceId of [
      "",
      "tr-123",
      `tr-${"0".repeat(32)}`,
      `tr-${"A".repeat(32)}`,
      `tr-${"a".repeat(33)}`,
    ]) {
      assert.equal(
        MlflowTracePartSchema.safeParse({ type: MLFLOW_TRACE_PART_TYPE, data: { traceId } })
          .success,
        false,
      );
    }
    assert.equal(
      MlflowTracePartSchema.safeParse({
        type: MLFLOW_TRACE_PART_TYPE,
        data: { ...data, token: "sensitive" },
      }).success,
      false,
    );
    assert.equal(
      MlflowTracePartSchema.safeParse({ type: MLFLOW_TRACE_PART_TYPE, data, transient: true })
        .success,
      false,
    );
    assert.equal(
      GenieDiagnosticResponseSchema.safeParse({ url: null, permissions: ["CAN MANAGE"] }).success,
      false,
    );
    assert.equal(
      GenieDiagnosticRequestSchema.safeParse({ conversationId: "chat", token: "sensitive" })
        .success,
      false,
    );
    assert.equal(
      DiagnosticDestinationSchema.safeParse({ owner: "genie", url: "javascript:alert(1)" }).success,
      false,
    );
    assert.equal(
      DiagnosticDestinationSchema.safeParse({ owner: "tool", url: null }).success,
      false,
    );
  });

  it("builds one encoded Genie diagnostic route from the shared segments", () => {
    const path = genieRoutePath(
      "sales/east",
      MASTRA_ROUTES.threads,
      "chat?one/two",
      MASTRA_ROUTES.diagnostic,
    );
    assert.equal(path, "/genie/sales%2Feast/threads/chat%3Fone%2Ftwo/diagnostic");
    assert.equal(decodeURIComponent(path.split("/")[2]!), "sales/east");
    assert.equal(decodeURIComponent(path.split("/")[4]!), "chat?one/two");
  });
  it("accepts only explicit feedback mode options", () => {
    assert.equal(FeedbackModeOptionSchema.parse("auto"), "auto");
    assert.throws(() => FeedbackModeOptionSchema.parse(true));
  });

  it("validates Genie rating and comment without requiring the original request", () => {
    assert.deepEqual(
      MastraFeedbackRequestSchema.parse({
        mode: "genie",
        spaceId: "space-1",
        conversationId: "conversation-1",
        messageId: "message-1",
        rating: "POSITIVE",
        comment: "Accurate.",
      }),
      {
        mode: "genie",
        spaceId: "space-1",
        conversationId: "conversation-1",
        messageId: "message-1",
        rating: "POSITIVE",
        comment: "Accurate.",
      },
    );
  });

  it("accepts neutral Genie feedback using the owning comment validation", () => {
    const input = {
      mode: "genie",
      spaceId: " space-1 ",
      conversationId: "conversation-1",
      messageId: "message-1",
      rating: "NONE",
      comment: " More detail. ",
    };
    assert.deepEqual(MastraFeedbackRequestSchema.parse(input), {
      ...input,
      spaceId: "space-1",
      comment: "More detail.",
    });
    for (const invalid of [
      { ...input, rating: "UNKNOWN" },
      { ...input, comment: "a".repeat(5_001) },
      { ...input, request: "obsolete" },
      { ...input, spaceId: " " },
    ]) {
      assert.equal(MastraFeedbackRequestSchema.safeParse(invalid).success, false);
    }
  });
});
