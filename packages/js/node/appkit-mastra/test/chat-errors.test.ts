import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { developmentChatErrorText } from "../src/_chat-errors.ts";

describe("development chat errors", () => {
  it("retains native error causes, stacks and provider diagnostics", () => {
    const provider = Object.assign(new Error("Provider rejected the response"), {
      statusCode: 429,
      requestId: "request-17",
      url: "https://models.example.com/responses",
      responseBody: JSON.stringify({ error: { code: "rate_limit", detail: "Retry later" } }),
      responseHeaders: { "retry-after": "5", "x-request-id": "request-17" },
      isRetryable: true,
    });
    const error = new Error("Model step failed", { cause: provider });
    const detail = JSON.parse(developmentChatErrorText(error));
    assert.equal(detail.message, error.message);
    assert.match(detail.stack, /chat-errors.test/);
    assert.equal(detail.cause.statusCode, 429);
    assert.equal(detail.cause.requestId, "request-17");
    assert.match(detail.cause.responseBody, /rate_limit/);
    assert.equal(detail.cause.responseHeaders["retry-after"], "5");
    assert.equal(detail.cause.isRetryable, true);
  });

  it("redacts credentials without dropping request IDs, usage, or response details", () => {
    const before = process.env.DATABRICKS_TOKEN;
    process.env.DATABRICKS_TOKEN = "configured-private-value";
    try {
      const detail = developmentChatErrorText({
        message: "Provider failed with configured-private-value and Bearer header-token",
        requestId: "request-17",
        totalTokens: 42,
        responseHeaders: { authorization: "header-token", cookie: "private-cookie" },
        responseBody: JSON.stringify({
          error: { message: "Endpoint failed", access_token: "body-token" },
        }),
        url: "https://user:private-password@models.example.com/responses?api_key=query-secret&requestId=request-17",
      });
      assert.doesNotMatch(
        detail,
        /configured-private-value|header-token|private-cookie|body-token|query-secret|private-password/,
      );
      assert.match(detail, /REDACTED/);
      assert.match(detail, /Endpoint failed/);
      assert.match(detail, /request-17/);
      assert.equal(JSON.parse(detail).totalTokens, 42);
    } finally {
      if (before === undefined) delete process.env.DATABRICKS_TOKEN;
      else process.env.DATABRICKS_TOKEN = before;
    }
  });

  it("includes the stack even when an upstream toJSON omits it", () => {
    const error = new Error("Error with minimal JSON");
    Object.assign(error, {
      toJSON: () => ({ name: "ProviderError", message: error.message, requestId: "request-18" }),
    });
    const detail = JSON.parse(developmentChatErrorText(error));
    assert.equal(detail.requestId, "request-18");
    assert.match(detail.stack, /chat-errors.test/);
  });

  it("handles circular provider data, BigInts, and hostile error serializers", () => {
    const circular: Record<string, unknown> = { message: "Circular provider data", amount: 12n };
    circular.details = circular;
    assert.match(developmentChatErrorText(circular), /Circular/);
    const error = Object.assign(new Error("Original failure"), {
      toJSON() {
        throw new Error("Broken serializer");
      },
      authorization: "never-include-this",
    });
    const detail = developmentChatErrorText(error);
    assert.match(detail, /Original failure/);
    assert.doesNotMatch(detail, /never-include-this/);
  });
});
