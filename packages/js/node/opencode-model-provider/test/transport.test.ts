import assert from "node:assert/strict";

import { describe, it } from "node:test";

import { validateResponsesRequest } from "../src/transport.ts";

describe("Unified Responses request boundary", () => {
  const baseUrl = "https://workspace.invalid/ai-gateway/mlflow/v1";

  it("omits Claude's prefix-bound history without losing tool results, compaction or current reasoning", async () => {
    const model = "system.ai.claude-fable-5-2";
    const history = [
      { type: "message", role: "user", content: "Check the marker" },
      { type: "compaction", id: "compact_1", encrypted_content: "checkpoint" },
      { type: "reasoning", summary: [{ type: "summary_text", text: "Summary" }] },
      { type: "function_call", call_id: "call_1", name: "check", arguments: "{}" },
      { type: "function_call_output", call_id: "call_1", output: "OK" },
    ];
    const opaque = { type: "reasoning", id: "rs_1", summary: [], encrypted_content: "opaque" };
    const body = {
      model,
      input: [opaque, ...history.slice(0, 3), { ...opaque, id: "rs_2" }, ...history.slice(3)],
      reasoning: { effort: "high" },
      include: ["reasoning.encrypted_content"],
      stream: true,
    };
    const original = new Request(`${baseUrl}/responses`, {
      method: "POST",
      headers: { "content-length": "999", "content-type": "application/json", "x-trace": "keep" },
      body: JSON.stringify(body),
    });
    const result = await validateResponsesRequest(original, baseUrl, model);
    assert.deepEqual(result.body, { ...body, input: history });
    assert.deepEqual(await result.request.clone().json(), result.body);
    assert.equal(result.request.headers.has("content-length"), false);
    assert.equal(result.request.headers.get("x-trace"), "keep");
    assert.deepEqual(await original.json(), body);
    assert.equal(
      (await validateResponsesRequest(result.request, baseUrl, model)).request,
      result.request,
    );
  });

  it("repairs only invalid replay names, keeping callable tools and result links intact", async () => {
    const model = "system.ai.gpt-6-3-astra";
    const prefix = "example_".repeat(10);
    const long = `${prefix}lookup`;
    const names = [long, `${prefix}list`, long, "a".repeat(64), "b", ""];
    const calls = names.map((name, i) => ({
      type: "function_call",
      name,
      call_id: `call_${i}`,
      id: `fc_${i}`,
      arguments: '{"a":1}',
    }));
    const outputs = calls.map(({ call_id }) => ({
      type: "function_call_output",
      call_id,
      output: long,
    }));
    const reasoning = { type: "reasoning", encrypted_content: "opaque", summary: [] };
    const body = {
      model,
      tools: [{ type: "function", name: long, parameters: { type: "object" } }],
      tool_choice: { type: "function", name: long },
      input: [...calls, ...outputs, reasoning],
    };
    const original = new Request(`${baseUrl}/responses`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    const result = await validateResponsesRequest(original, baseUrl, model);
    const replay = (await result.request.json()) as typeof body;
    const adapted = replay.input.slice(0, calls.length) as typeof calls;
    for (const [i, call] of adapted.entries()) {
      assert.match(call.name, /^[\w-]{1,64}$/);
      assert.deepEqual(call, { ...calls[i], name: call.name });
    }
    assert.notEqual(adapted[0]!.name, adapted[1]!.name);
    assert.equal(adapted[0]!.name, adapted[2]!.name);
    assert.equal(adapted[3]!.name, names[3]);
    assert.equal(adapted[4]!.name, names[4]);
    assert.deepEqual(replay, { ...body, input: [...adapted, ...outputs, reasoning] });
    assert.deepEqual(await original.json(), body);
  });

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

  it("normalizes the parameters of flat Responses function tools", async () => {
    const model = "system.ai.claude-test";
    const body = {
      model,
      input: [],
      tools: [
        {
          type: "function",
          name: "mailbox_manage",
          parameters: {
            anyOf: [
              {
                type: "object",
                properties: { action: { type: "string" }, folder: { type: "string" } },
                required: ["action", "folder"],
              },
              {
                type: "object",
                properties: { action: { type: "string" }, alias: { type: "string" } },
                required: ["action"],
              },
            ],
          },
        },
      ],
    };
    const result = await validateResponsesRequest(
      new Request(`${baseUrl}/responses`, { method: "POST", body: JSON.stringify(body) }),
      baseUrl,
      model,
    );

    assert.deepEqual(result.body.tools, [
      {
        type: "function",
        name: "mailbox_manage",
        parameters: {
          type: "object",
          properties: {
            action: { type: "string" },
            folder: { type: "string" },
            alias: { type: "string" },
          },
          required: ["action"],
        },
      },
    ]);
    assert.deepEqual(await result.request.json(), result.body);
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
