import assert from "node:assert/strict";

import { describe, it } from "node:test";

import { validateResponsesRequest } from "../src/transport.ts";

describe("Unified Responses request boundary", () => {
  it("validates a clone while preserving the original request and body bytes", async () => {
    const body = '{"model":"system.ai.gpt-test","input":[{"role":"user","content":"go"}]}';
    const request = new Request("https://workspace.invalid/ai-gateway/mlflow/v1/responses", {
      method: "POST",
      headers: {
        authorization: "Bearer bootstrap",
        "content-type": "application/json",
      },
      body,
    });

    const result = await validateResponsesRequest(
      request,
      "https://workspace.invalid/ai-gateway/mlflow/v1",
      "system.ai.gpt-test",
    );

    assert.equal(result.request, request);
    assert.deepEqual(result.body, {
      model: "system.ai.gpt-test",
      input: [{ role: "user", content: "go" }],
    });
    assert.equal(await request.text(), body);
  });

  it("normalizes top-level anyOf, oneOf, and allOf tool schemas into object roots", async () => {
    const body = {
      model: "system.ai.claude-test",
      input: [],
      tools: [
        {
          type: "function",
          function: {
            name: "mark_read",
            parameters: {
              anyOf: [
                {
                  type: "object",
                  properties: { references: { type: "array" }, action: { type: "string" } },
                  required: ["references", "action"],
                  additionalProperties: false,
                },
                {
                  type: "object",
                  properties: { folder: { type: "string" }, action: { type: "string" } },
                  required: ["folder", "action"],
                  additionalProperties: false,
                },
              ],
            },
          },
        },
        {
          type: "custom",
          name: "mailbox_manage",
          input_schema: {
            oneOf: [
              {
                type: "object",
                properties: { action: { type: "string" }, connectionId: { type: "string" } },
                required: ["action"],
              },
              {
                type: "object",
                properties: { action: { type: "string" }, alias: { type: "string" } },
                required: ["action"],
              },
            ],
          },
        },
        {
          type: "function",
          function: {
            name: "compound",
            parameters: {
              allOf: [
                {
                  type: "object",
                  properties: { action: { type: "string" } },
                  required: ["action"],
                },
                {
                  type: "object",
                  properties: { connectionId: { type: "string" } },
                  required: ["connectionId"],
                },
              ],
            },
          },
        },
      ],
    };
    const request = new Request("https://workspace.invalid/ai-gateway/mlflow/v1/responses", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

    const result = await validateResponsesRequest(
      request,
      "https://workspace.invalid/ai-gateway/mlflow/v1",
      "system.ai.claude-test",
    );

    assert.notEqual(result.request, request);
    assert.deepEqual(result.body.tools, [
      {
        type: "function",
        function: {
          name: "mark_read",
          parameters: {
            type: "object",
            properties: {
              references: { type: "array" },
              action: { type: "string" },
              folder: { type: "string" },
            },
            required: ["action"],
            additionalProperties: false,
          },
        },
      },
      {
        type: "custom",
        name: "mailbox_manage",
        input_schema: {
          type: "object",
          properties: {
            action: { type: "string" },
            connectionId: { type: "string" },
            alias: { type: "string" },
          },
          required: ["action"],
        },
      },
      {
        type: "function",
        function: {
          name: "compound",
          parameters: {
            type: "object",
            properties: { action: { type: "string" }, connectionId: { type: "string" } },
            required: ["action", "connectionId"],
          },
        },
      },
    ]);
    assert.deepEqual(JSON.parse(await result.request.text()), result.body);
  });

  it("rejects another destination, method, or model service", async () => {
    await assert.rejects(
      validateResponsesRequest(
        request("https://attacker.invalid/responses", "system.ai.gpt-test"),
        "https://workspace.invalid/ai-gateway/mlflow/v1",
        "system.ai.gpt-test",
      ),
      /must POST/,
    );
    await assert.rejects(
      validateResponsesRequest(
        new Request("https://workspace.invalid/ai-gateway/mlflow/v1/responses", { method: "GET" }),
        "https://workspace.invalid/ai-gateway/mlflow/v1",
        "system.ai.gpt-test",
      ),
      /must POST/,
    );
    await assert.rejects(
      validateResponsesRequest(
        request(
          "https://workspace.invalid/ai-gateway/mlflow/v1/responses",
          "system.ai.claude-test",
        ),
        "https://workspace.invalid/ai-gateway/mlflow/v1",
        "system.ai.gpt-test",
      ),
      /does not match/,
    );
  });
});

function request(url: string, model: string): Request {
  return new Request(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ model, input: [] }),
  });
}
