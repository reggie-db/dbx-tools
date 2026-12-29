import assert from "node:assert/strict";

import { describe, it } from "node:test";
import {
  AssistantMessage,
  CompactionPart,
  Message,
  ProviderID,
  ReasoningPart,
  TextPart,
  ToolCallPart,
  ToolMessage,
  ToolResultPart,
} from "@opencode/ai/effect";

import type { OpenCodeStoredMessage } from "../src/messages.ts";
import { openCodeRoutingMessages, openCodeSessionRoutingMessages } from "../src/messages.ts";

describe("OpenCode routing message projection", () => {
  it("projects canonical messages without changing the native request history", () => {
    const messages = [
      Message.make({ role: "system", content: "Keep this private." }),
      Message.make({
        role: "user",
        content: [
          { type: "text", text: "Fix the failing migration." },
          {
            type: "media",
            media: "https://example.invalid/schema.png",
            mediaType: "image/png",
            filename: "schema.png",
          },
        ],
      }),
      new AssistantMessage({
        role: "assistant",
        content: [
          ReasoningPart.make("Private chain of thought."),
          TextPart.make("I will inspect the current owner."),
          ToolCallPart.make({
            id: "call-1",
            name: "read",
            input: { path: "migration.ts" },
          }),
          ToolResultPart.make({
            id: "call-1",
            name: "read",
            result: { type: "text", value: "current implementation" },
          }),
          CompactionPart.make({
            provider: ProviderID.make("databricks"),
            text: "The migration owner and rollback requirement are established.",
          }),
        ],
      }),
      new ToolMessage({
        role: "tool",
        content: [
          ToolResultPart.make({
            id: "call-2",
            name: "test",
            result: {
              type: "json",
              value: { passed: false, failures: ["rollback"] },
            },
          }),
        ],
      }),
    ];
    const before = JSON.stringify(messages);

    assert.deepEqual(openCodeRoutingMessages(messages), [
      {
        role: "user",
        content: "Fix the failing migration.\n[file image/png]",
      },
      {
        role: "assistant",
        content:
          "I will inspect the current owner.\n" +
          "Tool result read: current implementation\n" +
          "The migration owner and rollback requirement are established.",
      },
      {
        role: "tool",
        content: 'Tool result test: {"passed":false,"failures":["rollback"]}',
      },
    ]);
    assert.equal(JSON.stringify(messages), before);
  });

  it("projects persisted session context available during early model resolution", () => {
    const messages: OpenCodeStoredMessage[] = [
      {
        id: "user-1",
        type: "user",
        time: { created: 1 },
        text: "Implement the transaction boundary.",
        files: [
          {
            data: "data:text/plain;base64,dGVzdA==",
            mime: "text/plain",
            source: { type: "uri", uri: "file:///workspace/plan.txt" },
          },
        ],
      },
      {
        id: "assistant-1",
        type: "assistant",
        time: { created: 2 },
        agent: "build",
        model: { providerID: "databricks", id: "databricks-gpt-test" },
        content: [
          { type: "reasoning", text: "Private reasoning." },
          { type: "text", text: "I found the database owner." },
          {
            type: "tool",
            id: "tool-1",
            name: "read",
            time: { created: 3, completed: 4 },
            state: {
              status: "completed",
              input: { path: "database.ts" },
              content: [
                { type: "text", text: "export class Database" },
                {
                  type: "file",
                  uri: "file:///tmp/schema.json",
                  mime: "application/json",
                  name: "schema.json",
                },
              ],
            },
          },
          {
            type: "tool",
            id: "tool-2",
            name: "test",
            time: { created: 5, completed: 6 },
            state: {
              status: "error",
              input: {},
              error: { type: "test", message: "rollback assertion failed" },
            },
          },
        ],
      },
      {
        id: "compaction-1",
        type: "compaction",
        time: { created: 7 },
        status: "completed",
        reason: "auto",
        summary: "The rollback assertion remains unresolved.",
      },
      {
        id: "system-1",
        type: "system",
        time: { created: 8 },
        text: "Private system instruction.",
      },
    ];
    const before = structuredClone(messages);

    assert.deepEqual(openCodeSessionRoutingMessages(messages), [
      {
        role: "user",
        content: "Implement the transaction boundary.\n[file text/plain]",
      },
      {
        role: "assistant",
        content:
          "I found the database owner.\n" +
          "Tool result read: export class Database\n[file application/json]\n" +
          "Tool error test: rollback assertion failed",
      },
      {
        role: "assistant",
        content: "The rollback assertion remains unresolved.",
      },
    ]);
    assert.deepEqual(messages, before);
  });

  it("makes only the latest non-blank completed checkpoint the routable request", () => {
    assert.deepEqual(
      openCodeSessionRoutingMessages([
        checkpoint("c1", "Older goal."),
        checkpoint("c2", "Newer goal."),
        checkpoint("c3", "  \n"),
        { ...checkpoint("c4", "Unfinished summary."), status: "running" },
      ]).map(({ role, content }) => [role, content.split("\n\n").at(-1)]),
      [
        ["assistant", "Older goal."],
        ["user", "Newer goal."],
      ],
    );
  });

  it("finds no request in blank checkpoints or system output alone", () => {
    assert.deepEqual(
      openCodeSessionRoutingMessages([
        checkpoint("c1", ""),
        checkpoint("c2", " "),
        { id: "s1", type: "system", time: { created: 1 }, text: "Run the deploy." },
      ]),
      [],
    );
  });

  it("prefers a real user request over any checkpoint", () => {
    for (const request of [
      { id: "u1", type: "user" as const, time: { created: 1 }, text: "Fix the tests." },
      {
        id: "u1",
        type: "user" as const,
        time: { created: 1 },
        text: "",
        files: [
          {
            data: "data:text/plain;base64,dGVzdA==",
            mime: "text/plain",
            source: { type: "uri" as const, uri: "file:///workspace/plan.txt" },
          },
        ],
      },
    ]) {
      for (const messages of [
        [checkpoint("c1", "Older goal."), request],
        [request, checkpoint("c1", "Older goal.")],
      ]) {
        const projected = openCodeSessionRoutingMessages(messages);
        assert.equal(projected.filter(({ role }) => role === "user").length, 1);
        assert.deepEqual(
          projected.find(({ role }) => role === "assistant"),
          { role: "assistant", content: "Older goal." },
        );
      }
    }
  });

  it("uses the checkpoint when the only user message is blank", () => {
    const projected = openCodeSessionRoutingMessages([
      checkpoint("c1", "Older goal."),
      { id: "u1", type: "user", time: { created: 1 }, text: "  " },
    ]);
    assert.match(projected[0]!.content, /not a new instruction[\s\S]*Older goal\./);
    assert.equal(projected[0]!.role, "user");
  });
});

function checkpoint(id: string, summary: string) {
  return {
    id,
    type: "compaction" as const,
    time: { created: 1 },
    status: "completed" as const,
    reason: "auto" as const,
    summary,
  };
}
