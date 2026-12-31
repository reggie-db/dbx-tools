import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { modelMessageSchema, type ModelMessage } from "ai";

import {
  decodeGatewayMessages,
  decodeGatewayRequest,
  deduplicateGatewayRequest,
  repairResponsesHistory,
  restoreFunctionCallNamespaces,
} from "../src/gateway-decode.ts";

describe("gateway protocol decoding", () => {
  it("returns schema-valid model messages for every supported protocol", () => {
    const requests = [
      ["openai-responses", { input: "hello" }],
      ["openai-chat", { messages: [{ role: "user", content: "hello" }] }],
      ["anthropic-messages", { messages: [{ role: "user", content: "hello" }] }],
    ] as const;

    for (const [protocol, body] of requests) {
      const decoded = decodeGatewayRequest(protocol, body);
      assert.equal(modelMessageSchema.array().safeParse(decoded.messages).success, true);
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
  /** Each tool call id in order, and the id of every tool result that follows its call. */
  const shape = (messages: readonly ModelMessage[]) =>
    messages.flatMap((message) =>
      Array.isArray(message.content)
        ? message.content.flatMap((part) =>
            part.type === "tool-call"
              ? [`call:${part.toolCallId}`]
              : part.type === "tool-result"
                ? [`result:${part.toolCallId}`]
                : [],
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
