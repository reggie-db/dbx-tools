import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceFetchClient } from "@dbx-tools/auth-fetch";
import { observeModelUsage, type ModelTranslationObservation } from "@dbx-tools/model";
import { decodeGatewayRequest } from "@dbx-tools/model-transport";
import type {
  ClientProtocol,
  ModelGenerationReport,
  ModelUsageReport,
} from "@dbx-tools/shared-model";
import type { GatewayRoute, ModelCapabilities } from "@dbx-tools/shared-model-gateway";

// oxlint-disable-next-line dbx-tools/no-relative-packages -- Reuse the model package's deterministic catalog fixture.
import { fixtureCatalogRecord } from "../../model/test/fixtures/model-catalog/record.ts";
import { isProfileUnavailableError } from "../src/profile-fallback.ts";
import { translateGatewayRequest } from "../src/translation.ts";
import {
  eventResponse,
  openUpstreamResponse,
  scriptedUpstream,
  upstreamResponse,
  type UpstreamWire,
} from "./fixtures/upstream.ts";

type Json = Record<string, unknown>;

const CAPABILITIES: ModelCapabilities = {
  responses: false,
  openResponses: false,
  chat: true,
  anthropic: false,
  embeddings: false,
  aiGatewayCodex: false,
  tools: true,
  reasoning: true,
  streaming: true,
  parallelTools: true,
  customTools: true,
  structuredOutput: true,
  webSearch: false,
  imageInput: true,
  applyPatch: true,
};

/** A model that is called through each wire format. */
const MODELS: Readonly<
  Record<UpstreamWire, { readonly id: string; readonly capabilities: ModelCapabilities }>
> = {
  chat: { id: "databricks-llama-4-maverick", capabilities: CAPABILITIES },
  responses: {
    id: "databricks-gpt-5-4",
    capabilities: { ...CAPABILITIES, responses: true, openResponses: true },
  },
  anthropic: {
    id: "databricks-claude-sonnet-4-5",
    capabilities: { ...CAPABILITIES, anthropic: true },
  },
};
const WIRES = ["chat", "responses", "anthropic"] as const satisfies readonly UpstreamWire[];
const CLIENTS = [
  "openai-chat",
  "openai-responses",
  "anthropic-messages",
] as const satisfies readonly ClientProtocol[];

const PATCH = '*** Begin Patch\n*** Update File: a.ts\n-"old"\n+"new"\n*** End Patch\n';
const LOOKUP = {
  type: "function",
  name: "lookup",
  parameters: { type: "object", properties: { q: { type: "string" } } },
};
const HELLO = { messages: [{ role: "user", content: "Hello" }] };

describe("model gateway translation", () => {
  it("answers every client protocol from every upstream wire format", async () => {
    for (const wire of WIRES) {
      for (const client of CLIENTS) {
        for (const stream of [false, true]) {
          const label = `${client} over ${wire}, stream=${stream}`;
          const { response, sent } = await translate(wire, client, { ...HELLO, stream });
          assert.equal(response.status, 200, label);
          assert.equal(sent.length, 1, label);
          assert.equal(sent[0]!.wire, wire, label);
          assert.match(await response.text(), /"ok"/, label);
        }
      }
    }
  });

  it("reports the usage and finish reason the AI SDK measured", async () => {
    for (const wire of WIRES) {
      for (const client of ["openai-chat", "anthropic-messages"] as const) {
        for (const stream of [false, true]) {
          const { response, observation } = await translate(wire, client, { ...HELLO, stream });
          const usage: ModelUsageReport[] = [];
          const generation: ModelGenerationReport[] = [];
          const observed = observeModelUsage(
            response,
            client,
            new AbortController().signal,
            (report) => usage.push(report),
            observation,
            (report) => {
              generation.push(report);
            },
          );
          await observed.text();
          const label = `${client} over ${wire}, stream=${stream}`;
          assert.equal(usage.length, 1, label);
          const { usage: counts, state, source } = usage[0]!;
          assert.deepEqual({ state, source }, { state: "complete", source: "ai-sdk" }, label);
          assert.equal(counts?.inputTokens, 11, label);
          assert.equal(counts?.cacheReadTokens, 2, label);
          assert.equal(counts?.outputTokens, 4, label);
          assert.deepEqual(
            generation,
            [
              ...(stream
                ? [{ type: "request.first-output", kind: "text" }, { type: "request.first-text" }]
                : []),
              { type: "generation.finished", finishReasons: ["stop"] },
            ],
            label,
          );
        }
      }
    }
  });

  it("returns a custom tool call as one, with the text the model wrote", async () => {
    for (const wire of WIRES) {
      for (const stream of [true, false]) {
        const { response, sent } = await translate(
          wire,
          "openai-responses",
          { input: "fix it", stream, tools: [{ type: "custom", name: "apply_patch" }] },
          () =>
            upstreamResponse(wire, {
              calls: [{ id: "call_1", name: "apply_patch", input: { input: PATCH } }],
            }),
        );
        const label = `${wire}, stream=${stream}`;
        // The model sees an ordinary function with one text field.
        assert.match(JSON.stringify(sent[0]!.body.tools), /"apply_patch"/, label);
        const calls = outputItems(await response.text(), stream);
        assert.equal(calls.length, 1, label);
        assert.equal(calls[0]!.type, "custom_tool_call", label);
        assert.equal(calls[0]!.name, "apply_patch", label);
        assert.equal(calls[0]!.call_id, "call_1", label);
        assert.equal(calls[0]!.input, PATCH, label);
      }
    }
  });

  it("sends the client's limits, sampling and stop sequences to the model", async () => {
    const body = { ...HELLO, max_tokens: 50, temperature: 0.4, stop: ["END"] };
    const chat = (await translate("chat", "openai-chat", body)).sent[0]!.body;
    assert.equal(chat.max_tokens, 50);
    assert.equal(chat.temperature, 0.4);
    assert.deepEqual(chat.stop, ["END"]);

    const anthropic = (await translate("anthropic", "openai-chat", body)).sent[0]!.body;
    assert.equal(anthropic.max_tokens, 50);
    assert.equal(anthropic.temperature, 0.4);
    assert.deepEqual(anthropic.stop_sequences, ["END"]);

    // The Responses API has no stop sequences.
    const responses = (await translate("responses", "openai-chat", body)).sent[0]!.body;
    assert.equal(responses.max_output_tokens, 50);
    assert.equal(responses.temperature, 0.4);
  });

  it("asks the model for the client's structured output", async () => {
    const schema = {
      type: "object",
      properties: { city: { type: "string" } },
      required: ["city"],
      additionalProperties: false,
    };
    const body = {
      ...HELLO,
      response_format: { type: "json_schema", json_schema: { name: "place", schema } },
    };
    const chat = (await translate("chat", "openai-chat", body)).sent[0]!.body;
    assert.deepEqual(chat.response_format, {
      type: "json_schema",
      json_schema: { name: "place", schema, strict: false },
    });

    const responses = (await translate("responses", "openai-chat", body)).sent[0]!.body;
    const { format } = responses.text as { format: Json };
    assert.equal(format.type, "json_schema");
    assert.equal(format.name, "place");
    assert.deepEqual(format.schema, schema);

    const anthropic = (await translate("anthropic", "openai-chat", body)).sent[0]!.body;
    assert.deepEqual(anthropic.output_config, { format: { type: "json_schema", schema } });
  });

  it("sends the reasoning effort and the one-call-per-turn setting where the API has them", async () => {
    const effort = { ...HELLO, reasoning_effort: "high" };
    const chat = (await translate("chat", "openai-chat", effort)).sent[0]!.body;
    assert.equal(chat.reasoning_effort, "high");
    const responses = (await translate("responses", "openai-chat", effort)).sent[0]!.body;
    assert.deepEqual(responses.reasoning, { effort: "high" });

    const serial = {
      input: "Hello",
      tools: [LOOKUP],
      tool_choice: "auto",
      parallel_tool_calls: false,
    };
    const anthropic = (await translate("anthropic", "openai-responses", serial)).sent[0]!.body;
    assert.deepEqual(anthropic.tool_choice, { type: "auto", disable_parallel_tool_use: true });
  });

  it("streams an adaptive Claude's thinking to a Responses client as a reasoning summary", async () => {
    const id = "databricks-claude-opus-5-6";
    const catalog = fixtureCatalogRecord(id, {
      capabilities: {
        ...fixtureCatalogRecord("base").capabilities,
        reasoning: { supported: true, mode: "adaptive", effort: ["low", "high", "max"] },
      },
    });
    const { sent, fetch } = scriptedUpstream(() =>
      eventResponse([
        {
          type: "message_start",
          message: {
            id: "msg_1",
            type: "message",
            role: "assistant",
            model: "upstream",
            content: [],
            stop_reason: null,
            stop_sequence: null,
            usage: { input_tokens: 9, output_tokens: 1 },
          },
        },
        {
          type: "content_block_start",
          index: 0,
          content_block: { type: "thinking", thinking: "" },
        },
        {
          type: "content_block_delta",
          index: 0,
          delta: { type: "thinking_delta", thinking: "Checking the files." },
        },
        {
          type: "content_block_delta",
          index: 0,
          delta: { type: "signature_delta", signature: "s" },
        },
        { type: "content_block_stop", index: 0 },
        { type: "content_block_start", index: 1, content_block: { type: "text", text: "" } },
        { type: "content_block_delta", index: 1, delta: { type: "text_delta", text: "ok" } },
        { type: "content_block_stop", index: 1 },
        {
          type: "message_delta",
          delta: { stop_reason: "end_turn", stop_sequence: null },
          usage: { output_tokens: 4 },
        },
        { type: "message_stop" },
      ]),
    );
    const route: GatewayRoute = {
      clientProtocol: "openai-responses",
      upstreamProtocol: "ai-sdk",
      upstreamModel: id,
      translateRequest: true,
      translateResponse: true,
      target: {
        id,
        aliases: [id],
        displayName: id,
        capabilities: { ...CAPABILITIES, anthropic: true },
        reasoningEfforts: ["low", "high", "max"],
        endpoint: { name: id, catalog },
      },
    };
    const response = await translateGatewayRequest(
      route,
      { model: id, input: "Hello", stream: true, reasoning: { effort: "high" } },
      new AbortController().signal,
      { client: workspaceClient(), fetch },
    );
    const events = streamedEvents(await response.text());

    assert.deepEqual(sent[0]!.body.thinking, { type: "adaptive", display: "summarized" });
    const deltas = events.filter(({ type }) => type === "response.reasoning_summary_text.delta");
    assert.deepEqual(
      deltas.map(({ delta }) => delta),
      ["Checking the files."],
    );
  });

  it("does not force a tool call when no tool can be sent", async () => {
    for (const wire of WIRES) {
      const { sent } = await translate(wire, "openai-responses", {
        input: "Hello",
        tools: [{ type: "web_search" }],
        tool_choice: "required",
      });
      assert.equal(sent[0]!.body.tools, undefined, wire);
      assert.notEqual(sent[0]!.body.tool_choice, "required", wire);
    }
  });

  it("passes an image URL to the model without fetching it", async () => {
    const url = "https://images.example.com/cat.png";
    const originalFetch = globalThis.fetch;
    const outside = scriptedUpstream();
    globalThis.fetch = outside.fetch;
    try {
      for (const wire of WIRES) {
        const { response, sent } = await translate(wire, "openai-chat", {
          messages: [{ role: "user", content: [{ type: "image_url", image_url: { url } }] }],
        });
        assert.equal(response.status, 200, wire);
        assert.match(JSON.stringify(sent[0]!.body), new RegExp(url), wire);
      }
      assert.deepEqual(outside.sent, []);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("returns an upstream error with its status, headers and body", async () => {
    const limited = JSON.stringify({ error_code: "REQUEST_LIMIT_EXCEEDED", message: "slow down" });
    const unsupported = JSON.stringify({
      error_code: "BAD_REQUEST",
      message: JSON.stringify({
        error: {
          message: "Unsupported value: 'none'. Supported values are: 'low', 'medium', and 'high'.",
          param: "reasoning.effort",
          type: "invalid_request_error",
        },
      }),
    });
    for (const wire of WIRES) {
      for (const stream of [false, true]) {
        for (const [status, text] of [
          [429, limited],
          [400, unsupported],
        ] as const) {
          const { response } = await translate(
            wire,
            "openai-chat",
            { ...HELLO, stream },
            () =>
              new Response(text, {
                status,
                headers: {
                  "content-type": "application/json",
                  "retry-after": "7",
                  "x-request-id": "request-1",
                },
              }),
          );
          const label = `${wire}, stream=${stream}, status=${status}`;
          assert.equal(response.status, status, label);
          assert.equal(response.headers.get("retry-after"), "7", label);
          assert.equal(response.headers.get("x-request-id"), "request-1", label);
          assert.equal(await response.text(), text, label);
        }
      }
    }
  });

  it("throws a connection failure, so another profile can serve the request", async () => {
    for (const wire of WIRES) {
      for (const stream of [false, true]) {
        await assert.rejects(
          translate(wire, "openai-chat", { ...HELLO, stream }, () => {
            throw new TypeError("fetch failed", {
              cause: Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }),
            });
          }),
          isProfileUnavailableError,
          `${wire}, stream=${stream}`,
        );
      }
    }
  });

  it("answers in the client's protocol when the model fails before any output", async () => {
    const lost = () =>
      new Response(
        new ReadableStream({
          pull: (controller) =>
            controller.error(Object.assign(new TypeError("terminated"), { code: "ECONNRESET" })),
        }),
        { headers: { "content-type": "text/event-stream" } },
      );
    for (const wire of WIRES) {
      for (const stream of [false, true]) {
        const { response, observation } = await translate(
          wire,
          "anthropic-messages",
          { ...HELLO, stream },
          lost,
        );
        const label = `${wire}, stream=${stream}`;
        assert.equal(response.status, 502, label);
        assert.equal(response.headers.get("content-type"), "application/json", label);
        const error = (await response.json()) as { type: string; error: { type: string } };
        assert.equal(error.type, "error", label);
        assert.equal(error.error.type, "api_error", label);
        assert.equal(observation.failure, "body-error", label);
      }
    }
  });

  it("rejects a conversation that ends with an unanswered tool call", async () => {
    for (const stream of [false, true]) {
      const { response, sent } = await translate("anthropic", "openai-responses", {
        stream,
        tools: [LOOKUP],
        input: [
          { type: "message", role: "user", content: "Hello" },
          { type: "function_call", call_id: "call_1", name: "lookup", arguments: "{}" },
        ],
      });
      assert.equal(response.status, 400);
      assert.equal(sent.length, 0);
      const { error } = (await response.json()) as { error: { type: string; message: string } };
      assert.equal(error.type, "invalid_request_error");
      assert.match(error.message, /call_1/);
    }
  });

  it("returns the answer of a model that did not follow a forced tool choice", async () => {
    for (const wire of WIRES) {
      for (const stream of [false, true]) {
        const { response } = await translate(wire, "openai-responses", {
          input: "Hello",
          stream,
          tools: [LOOKUP],
          tool_choice: "required",
        });
        const label = `${wire}, stream=${stream}`;
        assert.equal(response.status, 200, label);
        assert.equal(lastResponse(await response.text(), stream).status, "completed", label);
      }
    }
  });

  it("reports a reply that stops early as a failure", async () => {
    for (const wire of WIRES) {
      for (const stream of [false, true]) {
        const { response, observation } = await translate(
          wire,
          "openai-responses",
          { input: "Hello", stream },
          () => upstreamResponse(wire, { text: "par", truncated: true }),
        );
        const label = `${wire}, stream=${stream}`;
        const text = await response.text();
        if (stream) assert.equal(lastResponse(text, stream).status, "failed", label);
        else assert.equal(response.status, 502, label);
        assert.equal(observation.failure, "body-error", label);
      }
    }
  });

  it("reports the usage of a reply that fails", async () => {
    for (const stream of [false, true]) {
      const { response, observation } = await translate(
        "responses",
        "openai-responses",
        { input: "Hello", stream },
        () =>
          eventResponse([
            { type: "response.created", response: upstreamObject("in_progress") },
            {
              type: "response.failed",
              response: {
                ...upstreamObject("failed"),
                usage: { input_tokens: 11, output_tokens: 4, total_tokens: 15 },
              },
            },
          ]),
      );
      await response.text();
      assert.equal(response.status, 502, `stream=${stream}`);
      assert.equal(observation.failure, "body-error", `stream=${stream}`);
      assert.equal(observation.usage?.inputTokens, 11, `stream=${stream}`);
      assert.equal(observation.usage?.outputTokens, 4, `stream=${stream}`);
    }
  });

  it("throws the client's own reason when the request is aborted", async () => {
    for (const wire of WIRES) {
      for (const stream of [false, true]) {
        const controller = new AbortController();
        const reason = new Error("client left");
        await assert.rejects(
          translate(
            wire,
            "openai-chat",
            { ...HELLO, stream },
            () => {
              controller.abort(reason);
              throw reason;
            },
            controller.signal,
          ),
          (error) => error === reason,
          `${wire}, stream=${stream}`,
        );
      }
    }
  });

  it("stops the upstream reply when the client disconnects", async () => {
    for (const wire of WIRES) {
      const controller = new AbortController();
      const upstream = openUpstreamResponse(wire, { text: "ok" });
      const { response, observation } = await translate(
        wire,
        "openai-chat",
        { ...HELLO, stream: true },
        () => upstream.response,
        controller.signal,
      );
      const reader = response.body!.getReader();
      await reader.read();
      controller.abort(new Error("client left"));
      await upstream.cancelled;
      while (!(await reader.read()).done);
      assert.equal(observation.failure, "aborted", wire);
    }
  });

  it("sends namespace members as flat functions and returns their calls namespaced", async () => {
    const flat = "mcp__model_upgrade__request_model_upgrade";
    const schema = {
      type: "object",
      properties: { reason: { type: "string" } },
      required: ["reason"],
      additionalProperties: false,
    };
    for (const stream of [true, false]) {
      const { response, sent } = await translate(
        "responses",
        "openai-responses",
        {
          stream,
          input: [{ type: "message", role: "user", content: "upgrade" }],
          tools: [
            {
              type: "namespace",
              name: "mcp__model_upgrade",
              tools: [
                {
                  type: "function",
                  name: "request_model_upgrade",
                  description: "Ask for a stronger model.",
                  parameters: schema,
                },
              ],
            },
          ],
        },
        () =>
          upstreamResponse("responses", {
            calls: [{ id: "call_1", name: flat, input: { reason: "hard" } }],
          }),
      );
      const [tool] = sent[0]!.body.tools as Array<Json & { parameters: Json }>;
      assert.equal(tool?.name, flat, `stream=${stream}`);
      assert.equal(tool?.description, "Ask for a stronger model.");
      assert.deepEqual(tool?.parameters.properties, schema.properties);

      const text = await response.text();
      assert.doesNotMatch(text, new RegExp(flat), `stream=${stream}`);
      const [call] = outputItems(text, stream);
      assert.equal(call?.namespace, "mcp__model_upgrade", `stream=${stream}`);
      assert.equal(call?.name, "request_model_upgrade", `stream=${stream}`);
    }
  });

  it("translates the conversation of the body it is given, after an earlier decode", async () => {
    // A router decodes the original conversation first; that decode is cached.
    const original = { messages: [{ role: "user", content: "wire message" }] };
    decodeGatewayRequest("openai-chat", original);
    const { sent } = await translate("responses", "openai-chat", {
      messages: [...original.messages, { role: "user", content: "added note" }],
    });
    const upstreamBody = JSON.stringify(sent[0]!.body);
    assert.match(upstreamBody, /wire message/);
    assert.match(upstreamBody, /added note/);
  });
});

/** Translate one request to a model called through `wire`. */
async function translate(
  wire: UpstreamWire,
  clientProtocol: ClientProtocol,
  body: Readonly<Json>,
  respond?: Parameters<typeof scriptedUpstream>[0],
  signal: AbortSignal = new AbortController().signal,
) {
  const { id, capabilities } = MODELS[wire];
  const { sent, fetch } = scriptedUpstream(respond);
  const observation: ModelTranslationObservation = {};
  const route: GatewayRoute = {
    clientProtocol,
    upstreamProtocol: "ai-sdk",
    upstreamModel: id,
    translateRequest: true,
    translateResponse: true,
    target: { id, aliases: [id], displayName: id, capabilities, reasoningEfforts: [] },
  };
  const input = clientProtocol === "openai-responses" && "messages" in body;
  const response = await translateGatewayRequest(
    route,
    { ...body, ...(input ? { input: body.messages } : {}), model: id },
    signal,
    { client: workspaceClient(), fetch, observation },
  );
  return { response, sent, observation };
}

/** The completed output items of a streamed or JSON Responses reply. */
function outputItems(text: string, stream: boolean): Json[] {
  return stream
    ? streamedEvents(text).flatMap(({ type, item }) =>
        type === "response.output_item.done" ? [item as Json] : [],
      )
    : (JSON.parse(text) as { output: Json[] }).output;
}

/** The final response object of a streamed or JSON Responses reply. */
function lastResponse(text: string, stream: boolean): Json {
  return stream ? (streamedEvents(text).at(-1)?.response as Json) : (JSON.parse(text) as Json);
}

function streamedEvents(text: string): Json[] {
  return text
    .split("\n")
    .filter((line) => line.startsWith("data: {"))
    .map((line) => JSON.parse(line.slice("data: ".length)) as Json);
}

function upstreamObject(status: string): Json {
  return {
    id: "resp_1",
    object: "response",
    created_at: 1,
    model: "upstream",
    status,
    output: [],
  };
}

function workspaceClient(): WorkspaceFetchClient {
  return {
    async getHost() {
      return new URL("https://example.cloud.databricks.com");
    },
    async authenticate(headers: Headers) {
      headers.set("authorization", "Bearer token");
    },
  } as unknown as WorkspaceFetchClient;
}
