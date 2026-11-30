import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  directDatabricksRequestBody,
  gatewayResponseHeaders,
  repairDatabricksResponse,
} from "../src/transport.ts";

describe("model gateway transport", () => {
  it("drops unsupported parallel tool settings from direct Responses requests", () => {
    assert.deepEqual(
      directDatabricksRequestBody(
        {
          upstreamProtocol: "databricks-open-responses",
          upstreamModel: "databricks-gpt-5-6-sol",
        },
        {
          model: "gpt",
          input: "hello",
          parallel_tool_calls: true,
        },
      ),
      {
        model: "databricks-gpt-5-6-sol",
        input: "hello",
      },
    );
  });

  it("reuses the model-owned field sanitizer for direct Chat requests", () => {
    assert.deepEqual(
      directDatabricksRequestBody(
        {
          upstreamProtocol: "databricks-chat",
          upstreamModel: "databricks-gpt-5-6-sol",
        },
        {
          model: "gpt",
          messages: [],
          parallel_tool_calls: false,
          metadata: {},
        },
      ),
      {
        model: "databricks-gpt-5-6-sol",
        messages: [],
      },
    );
  });

  it("forwards protocol headers without leaking upstream cookies", () => {
    const headers = gatewayResponseHeaders(
      new Headers({
        "content-type": "text/event-stream",
        "x-provider-metadata": "preserved",
        "x-request-id": "request-1",
        "set-cookie": "secret=1",
      }),
    );

    assert.equal(headers.get("content-type"), "text/event-stream");
    assert.equal(headers.get("x-provider-metadata"), "preserved");
    assert.equal(headers.get("x-request-id"), "request-1");
    assert.equal(headers.has("set-cookie"), false);
  });

  it("repairs direct Chat content parts for strict OpenAI-compatible clients", async () => {
    const upstream = new Response(
      [
        `data: ${JSON.stringify({
          choices: [
            {
              delta: {
                role: "assistant",
                content: [
                  {
                    type: "reasoning",
                    summary: [{ type: "summary_text", text: "Checking identity." }],
                  },
                ],
              },
              finish_reason: null,
            },
          ],
        })}\n\n`,
        `data: ${JSON.stringify({
          choices: [
            {
              delta: { content: [{ type: "text", text: "I am Claude." }] },
              finish_reason: null,
            },
          ],
        })}\n\n`,
        `data: ${JSON.stringify({
          choices: [{ delta: {}, finish_reason: "stop" }],
        })}\n\n`,
        "data: null\n\n",
        "data: [DONE]\n\n",
      ].join(""),
      { headers: { "content-type": "text/event-stream" } },
    );

    const repaired = await repairDatabricksResponse(
      { upstreamProtocol: "databricks-chat" },
      upstream,
    );
    const body = await repaired.text();
    const events = body
      .split("\n")
      .filter((line) => line.startsWith("data: {"))
      .map((line) => JSON.parse(line.slice(6)));

    assert.equal(events[0].choices[0].delta.content, "");
    assert.equal(events[0].choices[0].delta.reasoning_content, "Checking identity.");
    assert.equal(events[1].choices[0].delta.content, "I am Claude.");
    assert.equal(events[2].choices[0].finish_reason, "stop");
    assert.doesNotMatch(body, /data: null/);
  });

  it("does not rebuild non-Chat protocol responses", async () => {
    const upstream = Response.json({ status: "completed" });
    assert.equal(
      await repairDatabricksResponse({ upstreamProtocol: "databricks-open-responses" }, upstream),
      upstream,
    );
  });
});
