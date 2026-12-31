import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APICallError, generateText, jsonSchema, streamText, tool } from "ai";

import {
  createDatabricksAnthropicFetch,
  createDatabricksImageModel,
  createDatabricksLanguageModel,
  createDatabricksResponsesFetch,
  createDatabricksServingFetch,
} from "../src/provider.ts";

const baseOptions = {
  modelId: "databricks-demo-model",
  host: "https://example.cloud.databricks.com/",
  headers: { authorization: "Bearer token" },
} as const;

describe("Databricks AI SDK provider", () => {
  it("accepts callable fetches and URL inputs while preserving native fetch APIs", async () => {
    for (const wrap of [
      createDatabricksAnthropicFetch,
      createDatabricksResponsesFetch,
      createDatabricksServingFetch,
    ]) {
      let received: string | undefined;
      const wrapped = wrap(async (input) => {
        received = input instanceof Request ? input.url : input.toString();
        return Response.json({ ok: true });
      });
      for (const key of Reflect.ownKeys(globalThis.fetch)) {
        assert.equal(Reflect.get(wrapped, key), Reflect.get(globalThis.fetch, key));
      }

      const url = new URL("https://example.com/serving-endpoints/model/invocations");
      assert.equal((await wrapped(url, { method: "POST", body: "{}" })).status, 200);
      assert.equal(received, url.href);
    }
  });

  it("constructs ProviderV4 models for every supported protocol", () => {
    const expectedProviders = {
      chat: "openai.chat",
      responses: "openai.responses",
      anthropic: "anthropic",
    } as const;

    for (const protocol of ["chat", "responses", "anthropic"] as const) {
      const model = createDatabricksLanguageModel({ ...baseOptions, protocol });
      assert.equal(model.modelId, baseOptions.modelId);
      assert.equal(model.provider, expectedProviders[protocol]);
      assert.equal(model.specificationVersion, "v4");
    }
  });

  for (const protocol of ["chat", "anthropic"] as const) {
    it(`passes image tool results as native multipart content to ${protocol}`, async () => {
      let requestBody: Record<string, unknown> | undefined;
      const model = createDatabricksLanguageModel({
        ...baseOptions,
        protocol,
        fetch: async (input, init) => {
          const request =
            input instanceof Request
              ? new Request(input, init)
              : new Request(input instanceof URL ? input.href : input, init);
          requestBody = (await request.json()) as Record<string, unknown>;
          return Response.json(
            protocol === "anthropic"
              ? {
                  id: "msg_image",
                  type: "message",
                  role: "assistant",
                  model: baseOptions.modelId,
                  content: [{ type: "text", text: "I see a chart." }],
                  stop_reason: "end_turn",
                  usage: { input_tokens: 1, output_tokens: 1 },
                }
              : {
                  id: "chatcmpl_image",
                  object: "chat.completion",
                  created: 1,
                  model: baseOptions.modelId,
                  choices: [
                    {
                      index: 0,
                      message: { role: "assistant", content: "I see a chart." },
                      finish_reason: "stop",
                    },
                  ],
                  usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
                },
          );
        },
      });
      await model.doGenerate({
        prompt: [
          { role: "user", content: [{ type: "text", text: "Describe the image." }] },
          {
            role: "assistant",
            content: [
              { type: "tool-call", toolCallId: "call_image", toolName: "read_image", input: {} },
            ],
          },
          {
            role: "tool",
            content: [
              {
                type: "tool-result",
                toolCallId: "call_image",
                toolName: "read_image",
                output: {
                  type: "content",
                  value: [
                    { type: "text", text: "Reference slide" },
                    {
                      type: "file",
                      data: { type: "data", data: "iVBORw0KGgo=" },
                      mediaType: "image/png",
                    },
                  ],
                },
              },
            ],
          },
        ],
      });
      const messages = requestBody?.messages as Array<{ role: string; content: unknown }>;
      if (protocol === "anthropic") {
        assert.deepEqual(messages.at(-1)?.content, [
          {
            type: "tool_result",
            tool_use_id: "call_image",
            content: [
              { type: "text", text: "Reference slide" },
              {
                type: "image",
                source: { type: "base64", data: "iVBORw0KGgo=", media_type: "image/png" },
              },
            ],
          },
        ]);
      } else {
        assert.deepEqual(messages.find(({ role }) => role === "tool")?.content, [
          { type: "text", text: "Reference slide" },
          { type: "image_url", image_url: { url: "data:image/png;base64,iVBORw0KGgo=" } },
        ]);
      }
    });
  }

  it("requires a bearer token for Anthropic providers", () => {
    assert.throws(
      () =>
        createDatabricksLanguageModel({
          ...baseOptions,
          protocol: "anthropic",
          headers: {},
        }),
      /did not produce a bearer token/,
    );
  });

  it("uses a custom provider namespace", () => {
    const model = createDatabricksLanguageModel({
      ...baseOptions,
      protocol: "responses",
      providerName: "databricks",
    });
    assert.equal(model.provider, "databricks.responses");
  });

  it("reports an image HTTP failure as a classifiable API call error", async () => {
    const model = createDatabricksImageModel({
      ...baseOptions,
      fetch: async () =>
        new Response("slow down", {
          status: 429,
          headers: { "retry-after": "7", "set-cookie": "session=secret" },
        }),
    });
    const error = await Promise.resolve(
      model.doGenerate({
        prompt: "Draw.",
        n: 1,
        size: undefined,
        aspectRatio: undefined,
        seed: undefined,
        files: undefined,
        mask: undefined,
        providerOptions: {},
      }),
    ).catch((caught: unknown) => caught);

    assert.ok(APICallError.isInstance(error));
    assert.equal(error.statusCode, 429);
    assert.equal(error.isRetryable, true);
    assert.equal(error.responseBody, "slow down");
    assert.equal(error.responseHeaders?.["retry-after"], "7");
    assert.equal(error.responseHeaders?.["set-cookie"], undefined);
    assert.ok(!JSON.stringify(error).includes("Bearer token"));
  });

  it("uses the native Gemini route for image generation and reference images", async () => {
    let received: Request | undefined;
    const model = createDatabricksImageModel({
      ...baseOptions,
      modelId: "system.ai.databricks-gemini-image",
      fetch: async (input, init) => {
        received =
          input instanceof Request
            ? new Request(input, init)
            : new Request(input instanceof URL ? input.href : input, init);
        return Response.json(
          {
            candidates: [
              {
                content: {
                  parts: [
                    { text: "Generated icon." },
                    { inlineData: { mimeType: "image/png", data: "aWNvbg==" } },
                  ],
                },
              },
            ],
            usageMetadata: {
              promptTokenCount: 4,
              candidatesTokenCount: 2,
              totalTokenCount: 6,
            },
          },
          { headers: { "x-request-id": "image-request" } },
        );
      },
    });

    const result = await model.doGenerate({
      prompt: "Create a square transparent icon.",
      n: 1,
      size: undefined,
      aspectRatio: "1:1",
      seed: undefined,
      files: [
        {
          type: "file",
          mediaType: "image/png",
          data: new Uint8Array([137, 80, 78, 71]),
        },
      ],
      mask: undefined,
      providerOptions: {},
      headers: { "x-generation": "brand", "x-omit": undefined },
    });

    assert.ok(received);
    assert.equal(
      received.url,
      "https://example.cloud.databricks.com/ai-gateway/gemini/v1beta/models/system.ai.databricks-gemini-image:generateContent",
    );
    assert.equal(received.headers.get("authorization"), "Bearer token");
    assert.equal(received.headers.get("x-generation"), "brand");
    assert.equal(received.headers.get("x-omit"), null);
    assert.deepEqual(JSON.parse(await received.clone().text()), {
      contents: [
        {
          role: "user",
          parts: [
            { text: "Create a square transparent icon." },
            { inlineData: { mimeType: "image/png", data: "iVBORw==" } },
          ],
        },
      ],
      generationConfig: {
        responseModalities: ["TEXT", "IMAGE"],
        imageConfig: { aspectRatio: "1:1" },
      },
    });
    assert.deepEqual(result.images, ["aWNvbg=="]);
    assert.deepEqual(result.usage, {
      inputTokens: 4,
      outputTokens: 2,
      totalTokens: 6,
    });
  });

  it("surfaces Chat Completions thinking as AI SDK reasoning", async () => {
    let received: Request | undefined;
    const model = createDatabricksLanguageModel({
      ...baseOptions,
      protocol: "chat",
      fetch: async (input, init) => {
        received =
          input instanceof Request
            ? new Request(input, init)
            : new Request(input instanceof URL ? input.href : input, init);
        return Response.json({
          id: "chatcmpl_1",
          created: 1,
          model: baseOptions.modelId,
          choices: [
            {
              finish_reason: "stop",
              message: {
                role: "assistant",
                content: [
                  {
                    type: "reasoning",
                    summary: [{ type: "summary_text", text: "Checking the result." }],
                  },
                  { type: "text", text: "The result is valid." },
                ],
              },
            },
          ],
          usage: { prompt_tokens: 2, completion_tokens: 4, total_tokens: 6 },
        });
      },
    });

    const result = await generateText({ model, prompt: "Check the result." });

    assert.equal(
      received?.url,
      "https://example.cloud.databricks.com/serving-endpoints/databricks-demo-model/invocations",
    );
    assert.ok(received);
    assert.equal(JSON.parse(await received.clone().text()).model, baseOptions.modelId);
    assert.equal(result.reasoningText, "Checking the result.");
    assert.equal(result.text, "The result is valid.");
  });

  it("sends Unity Gateway chat requests with the model service in the body", async () => {
    const requests: Array<{ url: string; model: unknown }> = [];
    const model = createDatabricksLanguageModel({
      ...baseOptions,
      modelId: "system.ai.meta-llama-3-3-70b-instruct",
      protocol: "chat",
      unityGateway: true,
      fetch: async (input, init) => {
        const request =
          input instanceof Request
            ? new Request(input, init)
            : new Request(input instanceof URL ? input.href : input, init);
        requests.push({ url: request.url, model: JSON.parse(await request.text()).model });
        return Response.json({
          id: "chatcmpl_1",
          object: "chat.completion",
          created: 1,
          model: "system.ai.meta-llama-3-3-70b-instruct",
          choices: [
            { index: 0, message: { role: "assistant", content: "ok" }, finish_reason: "stop" },
          ],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        });
      },
    });

    const result = await generateText({ model, prompt: "Say ok." });

    assert.equal(result.text, "ok");
    assert.deepEqual(requests, [
      {
        url: "https://example.cloud.databricks.com/ai-gateway/mlflow/v1/chat/completions",
        model: "system.ai.meta-llama-3-3-70b-instruct",
      },
    ]);
  });

  it("sends Unity Gateway Anthropic requests to the gateway Messages path", async () => {
    const urls: string[] = [];
    const model = createDatabricksLanguageModel({
      ...baseOptions,
      modelId: "system.ai.claude-opus-5-6",
      protocol: "anthropic",
      unityGateway: true,
      fetch: async (input, init) => {
        const request =
          input instanceof Request
            ? new Request(input, init)
            : new Request(input instanceof URL ? input.href : input, init);
        urls.push(request.url);
        return Response.json({
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "system.ai.claude-opus-5-6",
          content: [{ type: "text", text: "ok" }],
          stop_reason: "end_turn",
          usage: { input_tokens: 1, output_tokens: 1 },
        });
      },
    });

    const result = await generateText({ model, prompt: "Say ok." });

    assert.equal(result.text, "ok");
    assert.deepEqual(urls, [
      "https://example.cloud.databricks.com/ai-gateway/anthropic/v1/messages",
    ]);
  });

  /** Claude model with documented limits, recording each upstream body. */
  function limitedClaude(bodies: Array<Record<string, unknown>>) {
    return createDatabricksLanguageModel({
      ...baseOptions,
      modelId: "system.ai.claude-opus-5-6",
      protocol: "anthropic",
      unityGateway: true,
      limits: { forcedToolChoice: false, adaptiveThinkingOnly: true },
      fetch: async (input, init) => {
        const request =
          input instanceof Request
            ? new Request(input, init)
            : new Request(input instanceof URL ? input.href : input, init);
        bodies.push((await request.json()) as Record<string, unknown>);
        return Response.json({
          id: "msg_1",
          type: "message",
          role: "assistant",
          model: "system.ai.claude-opus-5-6",
          content: [{ type: "text", text: "ok" }],
          stop_reason: "end_turn",
          usage: { input_tokens: 1, output_tokens: 1 },
        });
      },
    });
  }

  const LOOKUP = { lookup: tool({ inputSchema: jsonSchema({ type: "object", properties: {} }) }) };

  it("rejects required and named tool choices for a model whose forcedToolChoice is false", async () => {
    for (const toolChoice of [
      "required" as const,
      { type: "tool" as const, toolName: "lookup" as const },
    ]) {
      const bodies: Array<Record<string, unknown>> = [];
      await assert.rejects(
        generateText({ model: limitedClaude(bodies), prompt: "Hi", tools: LOOKUP, toolChoice }),
        /system\.ai\.claude-opus-5-6 rejects or ignores a forced tool choice/,
      );
      assert.equal(bodies.length, 0);
    }
  });

  it("passes auto and none tool choices through and adapts budgeted thinking", async () => {
    for (const toolChoice of ["auto", "none"] as const) {
      const bodies: Array<Record<string, unknown>> = [];
      await generateText({
        model: limitedClaude(bodies),
        prompt: "Hi",
        tools: LOOKUP,
        toolChoice,
        providerOptions: { anthropic: { thinking: { type: "enabled", budgetTokens: 2048 } } },
      });
      assert.equal(bodies.length, 1);
      assert.deepEqual(bodies[0]!.thinking, { type: "adaptive", display: "summarized" });
      assert.doesNotMatch(JSON.stringify(bodies[0]!.messages), /Respond/);
      if (toolChoice === "auto") assert.deepEqual(bodies[0]!.tool_choice, { type: "auto" });
    }
  });

  it("sends the default output limit and prompt cache key on Unified Responses", async () => {
    const bodies: Array<Record<string, unknown>> = [];
    const model = createDatabricksLanguageModel({
      ...baseOptions,
      modelId: "system.ai.claude-opus-5-6",
      protocol: "responses",
      unityGateway: true,
      maxOutputTokens: 128_000,
      promptCacheKey: "thread-1",
      fetch: async (input, init) => {
        const request =
          input instanceof Request
            ? new Request(input, init)
            : new Request(input instanceof URL ? input.href : input, init);
        assert.equal(
          request.url,
          "https://example.cloud.databricks.com/ai-gateway/mlflow/v1/responses",
        );
        bodies.push(JSON.parse(await request.text()) as Record<string, unknown>);
        return Response.json({
          id: "resp_1",
          object: "response",
          created_at: 1,
          status: "completed",
          model: "system.ai.claude-opus-5-6",
          output: [],
          usage: {
            input_tokens: 1,
            input_tokens_details: { cached_tokens: 0 },
            output_tokens: 1,
            output_tokens_details: { reasoning_tokens: 0 },
            total_tokens: 2,
          },
        });
      },
    });

    await generateText({ model, prompt: "Plan the change." });
    await generateText({ model, prompt: "Plan the change.", maxOutputTokens: 500 });

    assert.deepEqual(
      bodies.map(({ max_output_tokens, prompt_cache_key }) => ({
        max_output_tokens,
        prompt_cache_key,
      })),
      [
        { max_output_tokens: 128_000, prompt_cache_key: "thread-1" },
        { max_output_tokens: 500, prompt_cache_key: "thread-1" },
      ],
    );
  });

  it("passes exact reasoning effort through the Responses provider", async () => {
    let received: Request | undefined;
    const model = createDatabricksLanguageModel({
      ...baseOptions,
      protocol: "responses",
      fetch: async (input, init) => {
        received =
          input instanceof Request
            ? new Request(input, init)
            : new Request(input instanceof URL ? input.href : input, init);
        return Response.json({
          id: "resp_1",
          object: "response",
          created_at: 1,
          status: "completed",
          model: baseOptions.modelId,
          output: [
            {
              id: "msg_1",
              type: "message",
              status: "completed",
              role: "assistant",
              content: [{ type: "output_text", text: "Done.", annotations: [] }],
            },
          ],
          usage: {
            input_tokens: 1,
            input_tokens_details: { cached_tokens: 0 },
            output_tokens: 1,
            output_tokens_details: { reasoning_tokens: 0 },
            total_tokens: 2,
          },
        });
      },
    });

    await generateText({
      model,
      prompt: "Check the result.",
      providerOptions: { openai: { reasoningEffort: "none" } },
    });

    assert.ok(received);
    assert.deepEqual(JSON.parse(await received.clone().text()).reasoning, { effort: "none" });
  });

  it("finishes a Responses provider stream when the terminal event arrives", async () => {
    const encoder = new TextEncoder();
    const model = createDatabricksLanguageModel({
      ...baseOptions,
      protocol: "responses",
      fetch: async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              for (const frame of [
                {
                  type: "response.created",
                  sequence_number: 0,
                  response: {
                    id: "resp_open",
                    object: "response",
                    created_at: 1,
                    status: "in_progress",
                    model: baseOptions.modelId,
                    output: [],
                  },
                },
                {
                  type: "response.output_item.added",
                  sequence_number: 1,
                  output_index: 0,
                  item: {
                    id: "msg_open",
                    type: "message",
                    status: "in_progress",
                    role: "assistant",
                    content: [],
                  },
                },
                {
                  type: "response.output_text.delta",
                  sequence_number: 2,
                  item_id: "msg_open",
                  output_index: 0,
                  content_index: 0,
                  delta: "Done.",
                },
                {
                  type: "response.output_item.done",
                  sequence_number: 3,
                  output_index: 0,
                  item: {
                    id: "msg_open",
                    type: "message",
                    status: "completed",
                    role: "assistant",
                    content: [{ type: "output_text", text: "Done.", annotations: [] }],
                  },
                },
                {
                  type: "response.completed",
                  sequence_number: 4,
                  response: {
                    id: "resp_open",
                    object: "response",
                    created_at: 1,
                    completed_at: 1,
                    status: "completed",
                    model: baseOptions.modelId,
                    output: [
                      {
                        id: "msg_open",
                        type: "message",
                        status: "completed",
                        role: "assistant",
                        content: [{ type: "output_text", text: "Done.", annotations: [] }],
                      },
                    ],
                    usage: {
                      input_tokens: 1,
                      input_tokens_details: { cached_tokens: 0 },
                      output_tokens: 1,
                      output_tokens_details: { reasoning_tokens: 0 },
                      total_tokens: 2,
                    },
                  },
                },
              ]) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(frame)}\n\n`));
              }
            },
          }),
          { headers: { "content-type": "text/event-stream" } },
        ),
    });
    const result = await model.doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: "Finish promptly." }] }],
    });

    const parts = [];
    for await (const part of result.stream) parts.push(part);

    const last = parts.at(-1);
    assert.ok(last?.type === "finish");
    assert.equal(last.finishReason.unified, "stop");
  });

  it("materializes empty streamed tool input as an empty object", async () => {
    const encoder = new TextEncoder();
    const model = createDatabricksLanguageModel({
      ...baseOptions,
      protocol: "chat",
      fetch: async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              const chunks = [
                {
                  id: "chatcmpl_tool",
                  object: "chat.completion.chunk",
                  created: 1,
                  model: baseOptions.modelId,
                  choices: [
                    {
                      index: 0,
                      delta: {
                        role: "assistant",
                        tool_calls: [
                          {
                            index: 0,
                            id: "call_1",
                            type: "function",
                            function: { name: "get_space_description", arguments: "" },
                          },
                        ],
                      },
                      finish_reason: null,
                    },
                  ],
                },
                {
                  id: "chatcmpl_tool",
                  object: "chat.completion.chunk",
                  created: 1,
                  model: baseOptions.modelId,
                  choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
                  usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
                },
              ];
              for (const chunk of chunks) {
                controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
              }
              controller.enqueue(encoder.encode("data: [DONE]\n\n"));
              controller.close();
            },
          }),
          { headers: { "content-type": "text/event-stream" } },
        ),
    });
    const raw = await model.doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: "Describe the space." }] }],
      tools: [
        {
          type: "function",
          name: "get_space_description",
          description: "Describe the configured space.",
          inputSchema: { type: "object", properties: {}, additionalProperties: false },
        },
      ],
    });
    const rawParts = [];
    for await (const part of raw.stream) rawParts.push(part);
    assert.ok(
      rawParts.some(
        (part) => part.type === "tool-input-delta" && part.id === "call_1" && part.delta === "{}",
      ),
    );
    const rawCall = rawParts.find((part) => part.type === "tool-call");
    assert.equal(rawCall?.type, "tool-call");
    if (rawCall?.type === "tool-call") assert.equal(rawCall.input, "{}");

    const result = streamText({
      model,
      prompt: "Describe the space.",
      tools: {
        get_space_description: tool({
          description: "Describe the configured space.",
          inputSchema: jsonSchema({ type: "object", properties: {}, additionalProperties: false }),
          execute: async () => ({ description: "Example" }),
        }),
      },
    });

    const parts = [];
    for await (const part of result.fullStream) parts.push(part);

    assert.ok(
      parts.some(
        (part) => part.type === "tool-input-delta" && part.id === "call_1" && part.delta === "{}",
      ),
    );
    const call = parts.find((part) => part.type === "tool-call");
    assert.equal(call?.type, "tool-call");
    if (call?.type === "tool-call") assert.deepEqual(call.input, {});
  });
});
