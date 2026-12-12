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
