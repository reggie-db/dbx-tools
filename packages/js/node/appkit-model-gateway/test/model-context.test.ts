import { strict as assert } from "node:assert";
import { describe, it } from "vitest";

import { estimateContextTokens, normalizeModelContext } from "../src/model-context.ts";

describe("normalizeModelContext", () => {
  it("preserves structured approval evidence without credential fields", async () => {
    const context = await normalizeModelContext(
      {
        description: "Remove archived records",
        table: "sales.archive",
        count: 25,
        permanent: true,
        password: "exclude-password",
        options: { token: "exclude-token", owner: "ops" },
      },
      { preserveStructuredData: true, tokenLimit: 256 },
    );
    assert.match(context.task, /"table":"sales.archive"/);
    assert.match(context.task, /"count":25/);
    assert.match(context.task, /"permanent":true/);
    assert.match(context.task, /"owner":"ops"/);
    assert.doesNotMatch(context.task, /exclude-password|exclude-token/);
  });
  it("normalizes strings, JSON strings, task objects, and Responses input", async () => {
    assert.equal((await normalizeModelContext("Explain the result")).task, "Explain the result");
    assert.match(
      (
        await normalizeModelContext(
          JSON.stringify({ messages: [{ role: "user", content: "Compare the models" }] }),
        )
      ).task,
      /Compare the models/,
    );
    assert.equal(
      (await normalizeModelContext({ request: { question: "Summarize the report" } })).task,
      "Summarize the report",
    );
    assert.match(
      (
        await normalizeModelContext({
          input: [
            {
              type: "message",
              role: "user",
              content: [{ type: "input_text", text: "Refactor the parser" }],
            },
          ],
        })
      ).task,
      /Refactor the parser/,
    );
  });

  it("uses AI SDK UI messages and removes reasoning and tool payloads", async () => {
    const context = await normalizeModelContext([
      { id: "1", role: "user", parts: [{ type: "text", text: "Find the regression" }] },
      {
        id: "2",
        role: "assistant",
        parts: [
          { type: "reasoning", text: "private chain" },
          { type: "text", text: "The regression is in parsing." },
          {
            type: "dynamic-tool",
            toolName: "shell",
            toolCallId: "call-1",
            state: "output-available",
            input: { authorization: "secret" },
            output: "sensitive tool output",
          },
        ],
      },
      { id: "3", role: "user", parts: [{ type: "text", text: "How should we fix it?" }] },
    ]);

    assert.match(context.task, /Find the regression/);
    assert.match(context.task, /How should we fix it/);
    assert.equal(context.task.includes("private chain"), false);
    assert.equal(context.task.includes("secret"), false);
    assert.equal(context.task.includes("sensitive tool output"), false);
  });

  it("limits tokens and ignores credential-shaped fields", async () => {
    const context = await normalizeModelContext(
      {
        prompt: "word ".repeat(500),
        metadata: { note: "exclude-metadata" },
        tools: [{ arguments: "exclude-arguments" }],
        authorization: "exclude-authorization",
      },
      { tokenLimit: 32 },
    );

    assert.ok(context.tokenCount <= 32);
    assert.equal(context.task.includes("exclude-"), false);
  });

  it("can retain tool output when requested", async () => {
    const context = await normalizeModelContext(
      [
        { role: "user", content: "Inspect the result" },
        { role: "tool", content: "Useful tool result" },
      ],
      { removeNonUsefulMessages: false },
    );
    assert.equal(
      context.events.some((event) => event.text === "Useful tool result"),
      true,
    );
  });
});

describe("estimateContextTokens", () => {
  it("counts four bytes of JSON per token, and at least one", () => {
    assert.equal(estimateContextTokens({ input: "x".repeat(3_988) }), 1_000);
    assert.equal(estimateContextTokens(""), 1);
  });

  it("counts an inline file the same whatever its size", () => {
    const estimates = (length: number) => {
      const data = "iVBORw0KGgo".padEnd(length, "A");
      const url = `data:image/png;base64,${data}`;
      const user = (part: unknown) => [{ role: "user", content: [part] }];
      return [
        { messages: user({ type: "image_url", image_url: { url } }) },
        { input: user({ type: "input_image", image_url: url }) },
        { input: user({ type: "input_file", file_data: url }) },
        { messages: user({ type: "image", source: { type: "base64", data } }) },
        user({ type: "file", mediaType: "image/png", data: { type: "data", data } }),
        user({ type: "file", mediaType: "image/png", data: Buffer.from(data) }),
      ].map((request) => estimateContextTokens(request));
    };
    const small = estimates(2_000);
    assert.deepEqual(estimates(2_000_000), small);
    for (const tokens of small) assert.ok(tokens > 1_600 && tokens < 1_700, String(tokens));
  });

  it("counts text in full, including a text document and encoded tool output", () => {
    const document = { type: "text", data: "plain words ".repeat(1_000) };
    const output = "QUJD".repeat(3_000);
    assert.ok(estimateContextTokens({ content: [{ type: "document", source: document }] }) > 3_000);
    assert.ok(estimateContextTokens({ input: [{ type: "function_call_output", output }] }) > 3_000);
  });
});
