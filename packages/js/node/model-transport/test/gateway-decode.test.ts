import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ClientProtocol } from "@dbx-tools/shared-model";
import { modelMessageSchema, type ModelMessage } from "ai";

import {
  decodeGatewayMessages,
  decodeGatewayRequest,
  parseToolChoice,
} from "../src/gateway-decode.ts";
import {
  deduplicateGatewayRequest,
  repairResponsesHistory,
  restoreFunctionCallNamespaces,
} from "../src/gateway-history.ts";

describe("gateway protocol decoding", () => {
  it("decodes plain string content from every supported protocol", () => {
    const requests = [
      ["openai-responses", { input: "hello" }],
      ["openai-chat", { messages: [{ role: "user", content: "hello" }] }],
      ["anthropic-messages", { messages: [{ role: "user", content: "hello" }] }],
    ] as const;

    for (const [protocol, body] of requests) {
      const decoded = decodeGatewayRequest(protocol, body);
      assert.deepEqual(decoded.messages, [{ role: "user", content: "hello" }], protocol);
    }
  });

  it("keeps string turns on both sides of an Anthropic conversation", () => {
    const decoded = decodeGatewayRequest("anthropic-messages", {
      system: "Be brief.",
      messages: [
        { role: "user", content: "hello" },
        { role: "assistant", content: "hi" },
        {
          role: "user",
          content: [
            { type: "text", text: "one" },
            { type: "text", text: "two" },
          ],
        },
      ],
    });
    assert.deepEqual(decoded.messages, [
      { role: "system", content: "Be brief." },
      { role: "user", content: "hello" },
      { role: "assistant", content: "hi" },
      { role: "user", content: "one\ntwo" },
    ]);
  });

  it("drops assistant turns that carry only reasoning or no content", () => {
    const anthropic = decodeGatewayRequest("anthropic-messages", {
      messages: [
        { role: "user", content: "hello" },
        { role: "assistant", content: [{ type: "thinking", thinking: "hmm", signature: "s" }] },
        { role: "user", content: "again" },
      ],
    });
    const chat = decodeGatewayRequest("openai-chat", {
      messages: [
        { role: "user", content: "hello" },
        { role: "assistant", content: null, reasoning_content: "hmm" },
        { role: "user", content: "again" },
      ],
    });
    for (const decoded of [anthropic, chat]) {
      assert.deepEqual(decoded.messages, [
        { role: "user", content: "hello" },
        { role: "user", content: "again" },
      ]);
    }
  });

  it("consolidates Codex developer instructions into one system message", () => {
    const decoded = decodeGatewayRequest("openai-responses", {
      input: [
        { type: "message", role: "developer", content: "First instruction" },
        { type: "message", role: "developer", content: "Second instruction" },
        { type: "message", role: "user", content: "Hello" },
      ],
    });

    assert.deepEqual(decoded.messages, [
      { role: "system", content: "First instruction\n\nSecond instruction" },
      { role: "user", content: "Hello" },
    ]);
  });

  it("maps a Codex custom tool to a provider-safe object schema", () => {
    const decoded = decodeGatewayRequest("openai-responses", {
      input: "Hello",
      tools: [{ type: "custom", name: "apply_patch", description: "Apply a patch" }],
    });

    assert.ok(decoded.tools.apply_patch);
  });

  it("decodes reasoning effort from every supported client field", () => {
    for (const body of [
      { reasoning_effort: "none" },
      { reasoning: { effort: "high" } },
      { output_config: { effort: "xhigh" } },
    ]) {
      const decoded = decodeGatewayRequest("openai-chat", body);
      assert.equal(
        decoded.reasoningEffort,
        body.reasoning_effort ?? body.reasoning?.effort ?? body.output_config?.effort,
      );
    }
  });

  it("decodes the output limit and stop sequences under each protocol's names", () => {
    assert.equal(
      decodeGatewayRequest("openai-chat", { max_completion_tokens: 12, max_tokens: 99 })
        .maxOutputTokens,
      12,
    );
    assert.equal(decodeGatewayRequest("anthropic-messages", { max_tokens: 7 }).maxOutputTokens, 7);
    assert.deepEqual(decodeGatewayRequest("openai-chat", { stop: "END" }).stopSequences, ["END"]);
    assert.deepEqual(decodeGatewayRequest("openai-chat", { stop: ["a", "b"] }).stopSequences, [
      "a",
      "b",
    ]);
    assert.deepEqual(
      decodeGatewayRequest("anthropic-messages", { stop_sequences: ["###"] }).stopSequences,
      ["###"],
    );
    assert.equal(decodeGatewayRequest("openai-chat", { stop: null }).stopSequences, undefined);
  });

  it("decodes structured output from every protocol with the client's strict flag", () => {
    const schema = { type: "object", properties: { ok: { type: "boolean" } } };
    assert.deepEqual(
      decodeGatewayRequest("openai-chat", {
        response_format: {
          type: "json_schema",
          json_schema: { name: "result", description: "Outcome", schema, strict: true },
        },
      }).responseFormat,
      { type: "json", schema, name: "result", description: "Outcome", strict: true },
    );
    assert.deepEqual(
      decodeGatewayRequest("openai-responses", {
        input: "hi",
        text: { format: { type: "json_schema", name: "result", schema, strict: false } },
      }).responseFormat,
      { type: "json", schema, name: "result", description: undefined, strict: false },
    );
    assert.deepEqual(
      decodeGatewayRequest("anthropic-messages", {
        output_config: { effort: "high", format: { type: "json_schema", schema } },
      }).responseFormat,
      { type: "json", schema, name: undefined, description: undefined, strict: undefined },
    );
    assert.deepEqual(
      decodeGatewayRequest("openai-chat", { response_format: { type: "json_object" } })
        .responseFormat,
      { type: "json" },
    );
    for (const body of [{}, { response_format: { type: "text" } }]) {
      assert.equal(decodeGatewayRequest("openai-chat", body).responseFormat, undefined);
    }
  });

  it("decodes disabled parallel tool calls from OpenAI and Anthropic requests", () => {
    assert.equal(
      decodeGatewayRequest("openai-chat", { parallel_tool_calls: false }).parallelToolCalls,
      false,
    );
    assert.equal(
      decodeGatewayRequest("anthropic-messages", {
        tool_choice: { type: "auto", disable_parallel_tool_use: true },
      }).parallelToolCalls,
      false,
    );
    assert.equal(
      decodeGatewayRequest("openai-chat", { parallel_tool_calls: true }).parallelToolCalls,
      undefined,
    );
  });

  it("keeps a tool's strict flag, but not on a schema whose root union was merged", () => {
    const parameters = { type: "object", properties: {}, additionalProperties: false };
    const union = { type: "object", oneOf: [{ type: "object", properties: {} }] };
    const { tools } = decodeGatewayRequest("openai-responses", {
      input: "hi",
      tools: [
        { type: "function", name: "loose", parameters, strict: false },
        { type: "function", name: "strict", parameters, strict: true },
        { type: "function", name: "unset", parameters },
        { type: "function", name: "union", parameters: union, strict: true },
      ],
    });
    assert.deepEqual(
      Object.entries(tools).map(([name, tool]) => [name, tool.strict]),
      [
        ["loose", false],
        ["strict", true],
        ["unset", undefined],
        ["union", false],
      ],
    );
  });

  it("removes only exact Responses items with the same stable identity", () => {
    const duplicate = {
      type: "function_call_output",
      call_id: "call-1",
      output: "result",
    };
    const conflicting = { ...duplicate, output: "different result" };
    const user = { type: "message", role: "user", content: "repeat me intentionally" };

    const normalized = deduplicateGatewayRequest("openai-responses", {
      input: [duplicate, { ...duplicate }, conflicting, user, { ...user }],
    });

    assert.equal(normalized.duplicateItems, 1);
    assert.deepEqual(normalized.body.input, [duplicate, conflicting, user, user]);
  });

  it("removes exact duplicate tool definitions for every gateway protocol", () => {
    const tool = {
      type: "function",
      function: {
        name: "search",
        description: "Search",
        parameters: { type: "object", properties: {} },
      },
    };

    for (const protocol of ["openai-responses", "openai-chat", "anthropic-messages"] as const) {
      const normalized = deduplicateGatewayRequest(protocol, {
        tools: [tool, { ...tool }, { ...tool, function: { ...tool.function, name: "read" } }],
      });
      assert.equal(normalized.duplicateTools, 1);
      assert.deepEqual(normalized.body.tools, [
        tool,
        { ...tool, function: { ...tool.function, name: "read" } },
      ]);
    }
  });

  it("preserves opaque Responses items without stable identities", () => {
    const message = { type: "message", role: "assistant", content: "same text" };
    const normalized = deduplicateGatewayRequest("openai-responses", {
      input: [message, { ...message }],
    });

    assert.equal(normalized.duplicateItems, 0);
    assert.deepEqual(normalized.body.input, [message, message]);
  });
});

describe("gateway content decoding", () => {
  const PNG = "iVBORw0KGgo=";
  const inline = (mediaType: string, data = PNG) => ({
    type: "file",
    data: { type: "data", data },
    mediaType,
  });
  const linked = (url: string, mediaType: string) => ({
    type: "file",
    data: { type: "url", url: new URL(url) },
    mediaType,
  });
  const see = { type: "text", text: "see" };
  const userContent = (protocol: ClientProtocol, ...content: unknown[]) => {
    const messages = [{ role: "user", content }];
    const decoded = decodeGatewayRequest(
      protocol,
      protocol === "openai-responses" ? { input: messages } : { messages },
    );
    assert.equal(modelMessageSchema.array().safeParse(decoded.messages).success, true);
    return decoded.messages[0]?.content;
  };

  it("decodes inline and linked images from every protocol", () => {
    const url = "https://example.com/cat.png";
    const detail = { providerOptions: { openai: { imageDetail: "low" } } };
    assert.deepEqual(
      userContent(
        "openai-responses",
        { type: "input_text", text: "see" },
        { type: "input_image", image_url: `data:image/png;base64,${PNG}`, detail: "low" },
        { type: "input_image", image_url: url },
      ),
      [see, { ...inline("image/png"), ...detail }, linked(url, "image")],
    );
    assert.deepEqual(
      userContent(
        "openai-chat",
        see,
        { type: "image_url", image_url: { url: `data:image/png;base64,${PNG}`, detail: "low" } },
        { type: "image_url", image_url: url },
      ),
      [see, { ...inline("image/png"), ...detail }, linked(url, "image")],
    );
    assert.deepEqual(
      userContent(
        "anthropic-messages",
        see,
        { type: "image", source: { type: "base64", media_type: "image/png", data: PNG } },
        { type: "image", source: { type: "url", url } },
      ),
      [see, inline("image/png"), linked(url, "image")],
    );
  });

  it("decodes documents and audio", () => {
    const pdf = `data:application/pdf;base64,${PNG}`;
    const url = "https://example.com/report.pdf";
    assert.deepEqual(
      userContent(
        "openai-responses",
        { type: "input_file", filename: "report.pdf", file_data: pdf },
        { type: "input_file", file_url: url },
      ),
      [{ ...inline("application/pdf"), filename: "report.pdf" }, linked(url, "application/pdf")],
    );
    assert.deepEqual(
      userContent(
        "openai-chat",
        { type: "file", file: { filename: "report.pdf", file_data: pdf } },
        { type: "input_audio", input_audio: { data: PNG, format: "mp3" } },
      ),
      [{ ...inline("application/pdf"), filename: "report.pdf" }, inline("audio/mpeg")],
    );
    assert.deepEqual(
      userContent("anthropic-messages", {
        type: "document",
        title: "report.pdf",
        source: { type: "base64", media_type: "application/pdf", data: PNG },
      }),
      [{ ...inline("application/pdf"), filename: "report.pdf" }],
    );
    assert.equal(
      userContent("anthropic-messages", see, {
        type: "document",
        source: { type: "text", media_type: "text/plain", data: "plain notes" },
      }),
      "see\nplain notes",
    );
  });

  it("replaces attachments no other model can read with a note", () => {
    for (const part of [
      { type: "input_image", file_id: "file-1" },
      { type: "input_image", image_url: "file:///etc/passwd" },
      { type: "input_image", image_url: "data:image/png,not-base64" },
    ]) {
      assert.match(String(userContent("openai-responses", part)), /^\[Attachment omitted/);
    }
    assert.match(
      String(
        userContent("anthropic-messages", {
          type: "image",
          source: { type: "file", file_id: "file-1" },
        }),
      ),
      /^\[Attachment omitted/,
    );
  });

  it("keeps images inside tool results and marks failed Anthropic results", () => {
    const outputOf = (messages: readonly ModelMessage[]) =>
      messages.flatMap((message) =>
        message.role === "tool"
          ? message.content.flatMap((part) => (part.type === "tool-result" ? [part.output] : []))
          : [],
      );
    const image = { type: "content", value: [see, inline("image/png")] };
    assert.deepEqual(
      outputOf(
        decodeGatewayRequest("openai-responses", {
          input: [
            { type: "function_call", call_id: "a", name: "view", arguments: "{}" },
            {
              type: "function_call_output",
              call_id: "a",
              output: [
                { type: "input_text", text: "see" },
                { type: "input_image", image_url: `data:image/png;base64,${PNG}` },
              ],
            },
          ],
        }).messages,
      ),
      [image],
    );
    assert.deepEqual(
      outputOf(
        decodeGatewayRequest("anthropic-messages", {
          messages: [
            {
              role: "assistant",
              content: [
                { type: "tool_use", id: "a", name: "view", input: {} },
                { type: "tool_use", id: "b", name: "view", input: {} },
              ],
            },
            {
              role: "user",
              content: [
                {
                  type: "tool_result",
                  tool_use_id: "a",
                  content: [
                    see,
                    {
                      type: "image",
                      source: { type: "base64", media_type: "image/png", data: PNG },
                    },
                  ],
                },
                { type: "tool_result", tool_use_id: "b", is_error: true, content: "boom" },
              ],
            },
          ],
        }).messages,
      ),
      [image, { type: "error-text", value: "boom" }],
    );
  });

  it("keeps structured tool output that is not message content as JSON text", () => {
    const decoded = decodeGatewayRequest("openai-responses", {
      input: [
        { type: "function_call", call_id: "a", name: "view", arguments: "{}" },
        { type: "function_call_output", call_id: "a", output: { rows: [1, 2] } },
        { type: "function_call", call_id: "b", name: "view", arguments: "{}" },
        { type: "function_call_output", call_id: "b", output: { type: "file", path: "a.txt" } },
      ],
    });
    assert.match(JSON.stringify(decoded.messages), /\{\\"rows\\":\[1,2\]\}/);
    assert.match(JSON.stringify(decoded.messages), /\\"path\\":\\"a\.txt\\"/);
  });
});

describe("gateway tool call decoding", () => {
  const inputs = (messages: readonly ModelMessage[]) =>
    messages.flatMap((message) =>
      message.role === "assistant" && Array.isArray(message.content)
        ? message.content.flatMap((part) => (part.type === "tool-call" ? [part.input] : []))
        : [],
    );

  it("gives every function call an object input", () => {
    const calls = ["", "{}", '{"q":1}', "[1]", "not json"].map((args, index) => ({
      type: "function_call",
      call_id: `call-${index}`,
      name: "run",
      arguments: args,
    }));
    const expected = [{}, {}, { q: 1 }, { input: "[1]" }, { input: "not json" }];
    assert.deepEqual(
      inputs(decodeGatewayRequest("openai-responses", { input: calls }).messages),
      expected,
    );
    assert.deepEqual(
      inputs(
        decodeGatewayRequest("openai-chat", {
          messages: [
            {
              role: "assistant",
              tool_calls: calls.map((call) => ({
                id: call.call_id,
                type: "function",
                function: { name: call.name, arguments: call.arguments },
              })),
            },
          ],
        }).messages,
      ),
      expected,
    );
  });

  it("always wraps a custom tool's text, even when the text is JSON", () => {
    const decoded = decodeGatewayRequest("openai-responses", {
      input: ['{"input":"nested"}', "*** Begin Patch", ""].map((input, index) => ({
        type: "custom_tool_call",
        call_id: `call-${index}`,
        name: "apply_patch",
        input,
      })),
      tools: [{ type: "custom", name: "apply_patch" }],
    });
    assert.deepEqual(inputs(decoded.messages), [
      { input: '{"input":"nested"}' },
      { input: "*** Begin Patch" },
      { input: "" },
    ]);
    assert.deepEqual([...decoded.customTools], ["apply_patch"]);
  });

  it("decodes custom tools and calls a Chat client nests under their type", () => {
    const decoded = decodeGatewayRequest("openai-chat", {
      messages: [
        {
          role: "assistant",
          tool_calls: [{ id: "a", type: "custom", custom: { name: "apply_patch", input: "x" } }],
        },
      ],
      tools: [{ type: "custom", custom: { name: "apply_patch", description: "Apply a patch" } }],
    });
    assert.deepEqual(inputs(decoded.messages), [{ input: "x" }]);
    assert.equal(decoded.tools.apply_patch?.description, "Apply a patch");
    assert.deepEqual([...decoded.customTools], ["apply_patch"]);
  });
});

describe("gateway tool decoding", () => {
  it("leaves out hosted tools that only their own provider can run", () => {
    const anthropic = decodeGatewayRequest("anthropic-messages", {
      tools: [
        { type: "web_search_20250305", name: "web_search", max_uses: 8 },
        { name: "read", input_schema: { type: "object", properties: {} } },
        { type: "custom", name: "write", input_schema: { type: "object", properties: {} } },
      ],
    });
    assert.deepEqual(Object.keys(anthropic.tools), ["read", "write"]);
    assert.equal(anthropic.customTools.size, 0, "an Anthropic custom tool is an ordinary one");
    const responses = decodeGatewayRequest("openai-responses", {
      input: "hi",
      tools: [{ type: "web_search" }, { type: "namespace", name: "empty", tools: [] }],
    });
    assert.deepEqual(Object.keys(responses.tools), []);
  });

  it("tells the model which grammar a custom tool's text must match", async () => {
    const grammar = 'start: "*** Begin Patch"';
    const custom = { name: "apply_patch", description: "Apply a patch" };
    const inputDescription = async (
      protocol: ClientProtocol,
      tool: Readonly<Record<string, unknown>>,
    ) => {
      const { tools } = decodeGatewayRequest(protocol, { input: "hi", tools: [tool] });
      const { jsonSchema } = tools.apply_patch!.inputSchema as {
        readonly jsonSchema: PromiseLike<{ readonly properties: Record<string, any> }>;
      };
      return (await jsonSchema).properties.input.description;
    };
    for (const description of [
      await inputDescription("openai-responses", {
        type: "custom",
        ...custom,
        format: { type: "grammar", syntax: "lark", definition: grammar },
      }),
      await inputDescription("openai-chat", {
        type: "custom",
        custom: {
          ...custom,
          format: { type: "grammar", grammar: { syntax: "lark", definition: grammar } },
        },
      }),
    ]) {
      assert.equal(description, `Text that matches this lark grammar:\n${grammar}`);
    }
  });
});

describe("gateway agent message decoding", () => {
  const CIPHERTEXT = "gAAAAAsynthetic-test-ciphertext-not-real==";

  it("decodes agent message text as user text and leaves encrypted content out", () => {
    const decoded = decodeGatewayRequest("openai-responses", {
      input: [
        { type: "message", role: "user", content: "setup" },
        {
          type: "agent_message",
          author: "/root",
          recipient: "/root/worker",
          content: [
            { type: "input_text", text: "Message Type: NEW_TASK\nPayload:\n" },
            { type: "encrypted_content", encrypted_content: CIPHERTEXT },
          ],
        },
        {
          type: "agent_message",
          author: "/root",
          recipient: "/root/worker",
          content: [{ type: "input_text", text: "Compute 4817 * 39." }],
        },
      ],
    });
    assert.deepEqual(decoded.messages, [
      { role: "user", content: "setup" },
      { role: "user", content: "Message Type: NEW_TASK\nPayload:\n" },
      { role: "user", content: "Compute 4817 * 39." },
    ]);
    assert.doesNotMatch(JSON.stringify(decoded), /synthetic-test-ciphertext/);
  });
});

describe("gateway tool result pairing", () => {
  const call = (id: string, name = "exec_command") => ({
    type: "function_call",
    call_id: id,
    name,
    arguments: "{}",
  });
  const output = (id: string) => ({
    type: "function_call_output",
    call_id: id,
    output: `ran ${id}`,
  });
  /** Each text turn's role, tool call id and tool result id, in order. */
  const shape = (messages: readonly ModelMessage[]) =>
    messages.flatMap((message) =>
      Array.isArray(message.content)
        ? message.content.map((part) =>
            part.type === "tool-call"
              ? `call:${part.toolCallId}`
              : part.type === "tool-result"
                ? `result:${part.toolCallId}`
                : message.role,
          )
        : [`${message.role}`],
    );

  it("answers unanswered calls and moves late results up to their calls", () => {
    // Codex history: two responses of two calls each, only the exec_command calls answered.
    const decoded = decodeGatewayRequest("openai-responses", {
      input: [
        { type: "message", role: "user", content: "Fix the collector" },
        call("patch-1", "apply_patch"),
        call("exec-1"),
        { type: "message", role: "assistant", content: "Checking tests." },
        call("patch-2", "apply_patch"),
        call("exec-2"),
        output("exec-1"),
        output("exec-2"),
        { type: "message", role: "user", content: "resume" },
      ],
    });
    assert.deepEqual(shape(decoded.messages), [
      "user",
      "call:patch-1",
      "call:exec-1",
      "assistant",
      "call:patch-2",
      "call:exec-2",
      "result:patch-1",
      "result:exec-1",
      "result:patch-2",
      "result:exec-2",
      "user",
    ]);
    const missing = decoded.messages.flatMap((message) =>
      message.role === "tool"
        ? message.content.flatMap((part) =>
            part.type === "tool-result" && part.toolCallId === "patch-1" ? [part] : [],
          )
        : [],
    );
    assert.equal(missing[0]?.toolName, "apply_patch");
    assert.match(JSON.stringify(missing[0]?.output), /No result was recorded/);
    assert.equal(modelMessageSchema.array().safeParse(decoded.messages).success, true);
  });

  it("sends one response's text and calls as one assistant message", () => {
    const decoded = decodeGatewayRequest("openai-responses", {
      input: [
        { type: "message", role: "assistant", content: "Checking." },
        call("a"),
        call("b"),
        output("a"),
        output("b"),
        call("c"),
        output("c"),
      ],
    });
    assert.deepEqual(
      decoded.messages.map((message) => message.role),
      ["assistant", "tool", "tool", "assistant", "tool"],
    );
  });

  it("answers a call id reused in a later turn with that turn's own result", () => {
    const decoded = decodeGatewayRequest("openai-chat", {
      messages: ["first", "second"].flatMap((content) => [
        { role: "user", content: "go" },
        {
          role: "assistant",
          tool_calls: [
            { id: "call_0", type: "function", function: { name: content, arguments: "{}" } },
          ],
        },
        { role: "tool", tool_call_id: "call_0", content },
      ]),
    });
    const results = decoded.messages.flatMap((message) =>
      message.role === "tool"
        ? message.content.flatMap((part) =>
            part.type === "tool-result" ? [[part.toolName, part.output]] : [],
          )
        : [],
    );
    assert.deepEqual(results, [
      ["first", { type: "text", value: "first" }],
      ["second", { type: "text", value: "second" }],
    ]);
  });

  it("puts each result right after the calls it answers when the client sends them later", () => {
    const decoded = decodeGatewayRequest("openai-responses", {
      input: [
        call("a"),
        { type: "message", role: "user", content: "interrupt" },
        output("a"),
        { type: "message", role: "user", content: "next" },
      ],
    });
    assert.deepEqual(shape(decoded.messages), ["call:a", "result:a", "user", "user"]);
  });

  it("drops a result whose call is not in the conversation", () => {
    const decoded = decodeGatewayRequest("openai-chat", {
      messages: [
        { role: "user", content: "hi" },
        { role: "tool", tool_call_id: "gone", content: "stale" },
        { role: "user", content: "again" },
      ],
    });
    assert.deepEqual(shape(decoded.messages), ["user", "user"]);
  });

  it("leaves well-formed parallel calls and a trailing unanswered call unchanged", () => {
    const input = [
      { type: "message", role: "user", content: "go" },
      call("a"),
      call("b"),
      output("a"),
      output("b"),
      call("c"),
    ];
    const decoded = decodeGatewayRequest("openai-responses", { input });
    assert.deepEqual(shape(decoded.messages), [
      "user",
      "call:a",
      "call:b",
      "result:a",
      "result:b",
      "call:c",
    ]);
  });
});

describe("repairResponsesHistory", () => {
  const CIPHERTEXT = "gAAAAAsynthetic-test-ciphertext-not-real==";
  const agentMessage = (encrypted_content: string) => ({
    type: "agent_message",
    author: "/root",
    recipient: "/root/worker",
    content: [
      { type: "input_text", text: "Message Type: NEW_TASK\nPayload:\n" },
      { type: "encrypted_content", encrypted_content },
    ],
  });
  const user = { type: "message", role: "user", content: "next" };

  it("turns readable encrypted_content into text", () => {
    for (const task of ["Compute 4817 * 39.", "continue"]) {
      const repaired = repairResponsesHistory("openai-responses", { input: [agentMessage(task)] });
      assert.equal(repaired.readableAgentMessages, 1);
      assert.deepEqual(repaired.body.input, [
        {
          ...agentMessage(task),
          content: [
            { type: "input_text", text: "Message Type: NEW_TASK\nPayload:\n" },
            { type: "input_text", text: task },
          ],
        },
      ]);
    }
  });

  it("drops reasoning that only its own response could use", () => {
    const summaryOnly = { type: "reasoning", id: "rs_1", summary: [{ text: "hm" }] };
    const encrypted = { type: "reasoning", summary: [], encrypted_content: CIPHERTEXT };
    const open = {
      type: "reasoning",
      summary: [],
      content: [{ type: "reasoning_text", text: "x" }],
    };
    const pending = { type: "function_call", call_id: "c", name: "read", arguments: "{}" };
    const repaired = repairResponsesHistory("openai-responses", {
      input: [user, encrypted, open, pending, summaryOnly],
    });
    assert.equal(repaired.droppedReasoning, 1);
    assert.equal(repaired.answeredCalls, 0, "a call followed only by dropped items is trailing");
    assert.deepEqual(repaired.body.input, [user, encrypted, open, pending]);
  });

  it("leaves ciphertext, other opaque tokens and encrypted reasoning unchanged", () => {
    const body = {
      input: [
        agentMessage(CIPHERTEXT),
        agentMessage("Zm9v".repeat(40)),
        { type: "reasoning", summary: [], encrypted_content: "readable words" },
      ],
    };
    assert.equal(repairResponsesHistory("openai-responses", body).body, body);
  });

  it("answers calls that later items left without an output", () => {
    const spawn = { type: "function_call", call_id: "spawn", name: "spawn_agent", arguments: "{}" };
    const patch = { type: "custom_tool_call", call_id: "patch", name: "apply_patch", input: "" };
    const read = { type: "function_call", call_id: "read", name: "read", arguments: "{}" };
    const readOutput = { type: "function_call_output", call_id: "read", output: "ok" };
    const repaired = repairResponsesHistory("openai-responses", {
      input: [spawn, patch, read, readOutput, user],
    });
    assert.equal(repaired.answeredCalls, 2);
    const output = "No result was recorded for this tool call.";
    assert.deepEqual(repaired.body.input, [
      spawn,
      { type: "function_call_output", call_id: "spawn", output },
      patch,
      { type: "custom_tool_call_output", call_id: "patch", output },
      read,
      readOutput,
      user,
    ]);
  });

  it("leaves pending trailing calls, answered calls and other protocols unchanged", () => {
    const pending = { type: "function_call", call_id: "c", name: "read", arguments: "{}" };
    const answered = { type: "function_call_output", call_id: "c", output: "ok" };
    for (const input of [[user, pending], [pending, user, answered], "hello"]) {
      const body = { input };
      assert.equal(repairResponsesHistory("openai-responses", body).body, body);
    }
    const chat = { input: [agentMessage("Compute 2 + 2."), pending, user] };
    assert.equal(repairResponsesHistory("openai-chat", chat).body, chat);
  });
});

describe("restoreFunctionCallNamespaces", () => {
  const namespaceTool = (name: string, ...members: string[]) => ({
    type: "namespace",
    name,
    tools: members.map((member) => ({ type: "function", name: member })),
  });

  it("restores a namespace from a loaded tool_search_output", () => {
    const restored = restoreFunctionCallNamespaces("openai-responses", {
      tools: [{ type: "function", name: "exec_command" }],
      input: [
        { type: "tool_search_output", tools: [namespaceTool("mcp__paseo", "attachment_updates")] },
        { type: "function_call", name: "attachment_updates", call_id: "toolu_1", arguments: "{}" },
        { type: "function_call", name: "exec_command", call_id: "call_2", arguments: "{}" },
      ],
    });
    assert.equal(restored.restored, 1);
    const input = restored.body.input as Record<string, unknown>[];
    assert.equal(input[1]!.namespace, "mcp__paseo");
    assert.equal(Object.hasOwn(input[2]!, "namespace"), false);
  });

  it("restores a namespace from request tools and keeps existing namespaces", () => {
    const restored = restoreFunctionCallNamespaces("openai-responses", {
      tools: [namespaceTool("mcp__a", "search")],
      input: [
        { type: "function_call", name: "search", call_id: "1" },
        { type: "function_call", name: "search", namespace: "mcp__b", call_id: "2" },
      ],
    });
    const input = restored.body.input as Record<string, unknown>[];
    assert.equal(input[0]!.namespace, "mcp__a");
    assert.equal(input[1]!.namespace, "mcp__b");
  });

  it("restores the namespace of a custom tool call", () => {
    const restored = restoreFunctionCallNamespaces("openai-responses", {
      tools: [{ type: "namespace", name: "mcp__a", tools: [{ type: "custom", name: "patch" }] }],
      input: [{ type: "custom_tool_call", name: "patch", call_id: "1", input: "x" }],
    });
    const input = restored.body.input as Record<string, unknown>[];
    assert.equal(input[0]!.namespace, "mcp__a");
  });

  it("leaves ambiguous and top-level names unchanged", () => {
    const body = {
      tools: [
        namespaceTool("mcp__a", "search", "shell"),
        namespaceTool("mcp__b", "search"),
        { type: "function", name: "shell" },
      ],
      input: [
        { type: "function_call", name: "search", call_id: "1" },
        { type: "function_call", name: "shell", call_id: "2" },
      ],
    };
    const restored = restoreFunctionCallNamespaces("openai-responses", body);
    assert.equal(restored.restored, 0);
    assert.equal(restored.body, body);
  });

  it("ignores other protocols", () => {
    const body = { input: [{ type: "function_call", name: "search" }] };
    assert.equal(restoreFunctionCallNamespaces("openai-chat", body).body, body);
  });
});

describe("gateway tool_choice decoding", () => {
  const fn = (name: string) => ({ type: "function", name, parameters: { type: "object" } });
  const decode = (protocol: Parameters<typeof decodeGatewayRequest>[0], tool_choice: unknown) => {
    const { toolChoice, activeTools } = decodeGatewayRequest(protocol, {
      input: "hi",
      messages: [{ role: "user", content: "hi" }],
      tools: [fn("a"), fn("b")],
      tool_choice,
    });
    return { toolChoice, activeTools };
  };

  it("maps every protocol's choice onto the AI SDK form", () => {
    assert.deepEqual(decode("openai-responses", "required"), {
      toolChoice: "required",
      activeTools: undefined,
    });
    assert.deepEqual(decode("openai-chat", "none").toolChoice, "none");
    assert.deepEqual(decode("anthropic-messages", { type: "any" }).toolChoice, "required");
    assert.deepEqual(decode("anthropic-messages", { type: "tool", name: "b" }).toolChoice, {
      type: "tool",
      toolName: "b",
    });
    assert.deepEqual(
      decode("openai-chat", { type: "function", function: { name: "a" } }).toolChoice,
      {
        type: "tool",
        toolName: "a",
      },
    );
    assert.deepEqual(decode("openai-responses", { type: "function", name: "missing" }), {
      toolChoice: undefined,
      activeTools: undefined,
    });
  });

  it("drops a choice when the request has no tool the model can use", () => {
    const search = [{ type: "web_search_20250305", name: "web_search" }];
    for (const tools of [undefined, [], search]) {
      for (const tool_choice of [{ type: "any" }, { type: "auto" }, { type: "none" }]) {
        const decoded = decodeGatewayRequest("anthropic-messages", {
          messages: [{ role: "user", content: "hi" }],
          tools,
          tool_choice,
        });
        assert.equal(decoded.toolChoice, undefined);
      }
    }
  });

  it("restricts the turn to allowed_tools in Responses and Chat shapes", () => {
    assert.deepEqual(
      decode("openai-responses", { type: "allowed_tools", mode: "required", tools: [fn("b")] }),
      { toolChoice: "required", activeTools: ["b"] },
    );
    assert.deepEqual(
      decode("openai-chat", {
        type: "allowed_tools",
        allowed_tools: { mode: "auto", tools: [{ type: "function", function: { name: "a" } }] },
      }),
      { toolChoice: "auto", activeTools: ["a"] },
    );
  });
});

describe("client tool_choice parsing", () => {
  it("reads what each protocol's choice requires without the tool list", () => {
    const named = { mode: "required", tool: "lookup" };
    const cases: ReadonlyArray<readonly [unknown, unknown]> = [
      ["required", { mode: "required" }],
      [{ type: "any" }, { mode: "required" }],
      [{ type: "tool", name: "lookup" }, named],
      [{ type: "function", name: "lookup" }, named],
      [{ type: "function", function: { name: "lookup" } }, named],
      [{ type: "custom", name: "lookup" }, named],
      [{ type: "custom", custom: { name: "lookup" } }, named],
      [
        {
          type: "allowed_tools",
          mode: "required",
          tools: [
            { type: "function", name: "a" },
            { type: "custom", name: "b" },
          ],
        },
        { mode: "required", allowed: ["a", "b"] },
      ],
      [
        {
          type: "allowed_tools",
          allowed_tools: {
            mode: "auto",
            tools: [{ type: "function", function: { name: "b" } }],
          },
        },
        { mode: "auto", allowed: ["b"] },
      ],
      ["auto", { mode: "auto" }],
      ["none", { mode: "none" }],
      [{ type: "auto" }, { mode: "auto" }],
      [undefined, undefined],
      [{ type: "web_search" }, undefined],
    ];
    for (const [choice, expected] of cases) {
      assert.deepEqual(parseToolChoice(choice), expected, JSON.stringify(choice));
    }
  });
});

describe("gateway conversation decode cache", () => {
  it("decodes a conversation once and again only when it is replaced", () => {
    const input = [{ type: "message", role: "user", content: "hi" }];
    const body = { instructions: "be terse", input };
    const first = decodeGatewayMessages("openai-responses", body);
    assert.equal(
      decodeGatewayMessages("openai-responses", { ...body, reasoning: { effort: "high" } }),
      first,
    );
    assert.equal(decodeGatewayRequest("openai-responses", body).messages, first);
    const replaced = decodeGatewayMessages("openai-responses", {
      ...body,
      input: [...input, { type: "message", role: "user", content: "note" }],
    });
    assert.notEqual(replaced, first);
    assert.equal(replaced.length, first.length + 1);
    assert.notEqual(
      decodeGatewayMessages("openai-responses", { ...body, instructions: "other" }),
      first,
    );
  });
});
