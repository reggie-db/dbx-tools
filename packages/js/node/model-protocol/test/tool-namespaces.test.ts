import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decodeGatewayRequest } from "../src/gateway-decode.ts";
import {
  flattenNamespacedRequest,
  namespacedToolNames,
  restoreNamespacedResponse,
  restoreNamespacedResponsesEvent,
} from "../src/tool-namespaces.ts";

const UPGRADE_SCHEMA = {
  type: "object",
  properties: { reason: { type: "string", description: "Why a stronger model is needed." } },
  required: ["reason"],
  additionalProperties: false,
};
const upgradeNamespace = {
  type: "namespace",
  name: "mcp__model_upgrade",
  description: "Model upgrade tools",
  tools: [
    {
      type: "function",
      name: "request_model_upgrade",
      description: "Ask for a stronger model.",
      parameters: UPGRADE_SCHEMA,
    },
  ],
};
const body = {
  input: [
    { type: "message", role: "user", content: "Upgrade please." },
    {
      type: "function_call",
      call_id: "call_1",
      namespace: "mcp__model_upgrade",
      name: "request_model_upgrade",
      arguments: '{"reason":"hard"}',
    },
    { type: "function_call_output", call_id: "call_1", output: "409" },
  ],
  tools: [
    { type: "function", name: "exec_command", parameters: { type: "object", properties: {} } },
    upgradeNamespace,
  ],
  tool_choice: { type: "function", namespace: "mcp__model_upgrade", name: "request_model_upgrade" },
};

describe("namespaced tool names", () => {
  it("gives each member a provider-safe flat name and keeps top-level names", () => {
    const names = namespacedToolNames(body)!;
    assert.deepEqual(
      [...names.memberByFlat.entries()],
      [
        [
          "mcp__model_upgrade__request_model_upgrade",
          { namespace: "mcp__model_upgrade", name: "request_model_upgrade" },
        ],
      ],
    );
    assert.equal(namespacedToolNames({ tools: [body.tools[0]] }), undefined);
  });

  it("keeps duplicate member names, top-level clashes and long names distinct and valid", () => {
    const long = "x".repeat(80);
    const names = namespacedToolNames({
      tools: [
        { type: "function", name: "a__run" },
        { type: "namespace", name: "a", tools: [{ type: "function", name: "run" }] },
        { type: "namespace", name: "b", tools: [{ type: "function", name: "run" }] },
        { type: "namespace", name: "mcp.ns", tools: [{ type: "function", name: "do it" }] },
        {
          type: "namespace",
          name: long,
          tools: [
            { type: "function", name: "one" },
            { type: "function", name: "two" },
          ],
        },
      ],
    })!;
    const flat = [...names.memberByFlat.keys()];
    assert.equal(new Set(flat).size, 5);
    assert.ok(!flat.includes("a__run"), "a top-level function keeps its name");
    for (const name of flat) assert.match(name, /^[A-Za-z_][A-Za-z0-9_-]{0,63}$/);
    assert.ok(flat.includes("b__run"));
    assert.ok(flat.includes("mcp_ns__do_it"));
    for (const [name, member] of names.memberByFlat) {
      assert.equal(names.flatByMember.get(`${member.namespace}\u0000${member.name}`), name);
    }
  });

  it("flattens tools, replayed calls, tool_choice, allowed_tools and loaded tools", () => {
    const names = namespacedToolNames({
      ...body,
      input: [
        ...body.input,
        {
          type: "tool_search_output",
          tools: [
            {
              type: "namespace",
              name: "mcp__more",
              tools: [{ type: "function", name: "lookup", parameters: UPGRADE_SCHEMA }],
            },
          ],
        },
      ],
    })!;
    const flat = flattenNamespacedRequest(
      {
        ...body,
        input: [
          ...body.input,
          {
            type: "tool_search_output",
            tools: [
              {
                type: "namespace",
                name: "mcp__more",
                tools: [{ type: "function", name: "lookup", parameters: UPGRADE_SCHEMA }],
              },
            ],
          },
        ],
      },
      names,
    );
    assert.deepEqual(flat.tools, [
      body.tools[0],
      {
        type: "function",
        name: "mcp__model_upgrade__request_model_upgrade",
        description: "Ask for a stronger model.",
        parameters: UPGRADE_SCHEMA,
      },
    ]);
    const input = flat.input as Array<Record<string, unknown>>;
    assert.equal(input[1]!.name, "mcp__model_upgrade__request_model_upgrade");
    assert.equal(input[1]!.namespace, undefined);
    assert.deepEqual(
      (input[3]!.tools as Array<Record<string, unknown>>)[0]!.name,
      "mcp__more__lookup",
    );
    assert.deepEqual(flat.tool_choice, {
      type: "function",
      name: "mcp__model_upgrade__request_model_upgrade",
    });
    const allowed = flattenNamespacedRequest(
      {
        ...body,
        tool_choice: {
          type: "allowed_tools",
          mode: "required",
          tools: [
            { type: "function", namespace: "mcp__model_upgrade", name: "request_model_upgrade" },
          ],
        },
      },
      names,
    );
    assert.deepEqual(allowed.tool_choice, {
      type: "allowed_tools",
      mode: "required",
      tools: [{ type: "function", name: "mcp__model_upgrade__request_model_upgrade" }],
    });
  });

  it("restores namespaced calls in events, streams and JSON responses", async () => {
    const names = namespacedToolNames(body)!;
    const flatItem = {
      type: "function_call",
      id: "fc_1",
      call_id: "call_2",
      name: "mcp__model_upgrade__request_model_upgrade",
      arguments: '{"reason":"x"}',
    };
    const restoredItem = {
      ...flatItem,
      namespace: "mcp__model_upgrade",
      name: "request_model_upgrade",
    };
    assert.deepEqual(
      restoreNamespacedResponsesEvent(
        { type: "response.output_item.added", item: flatItem },
        names,
      ),
      { type: "response.output_item.added", item: restoredItem },
    );
    const exec = { type: "function_call", name: "exec_command", arguments: "{}" };
    const completed = { type: "response.completed", response: { output: [flatItem, exec] } };
    assert.deepEqual(restoreNamespacedResponsesEvent(completed, names), {
      type: "response.completed",
      response: { output: [restoredItem, exec] },
    });

    const frames = [
      `event: response.output_item.added\ndata: ${JSON.stringify({ type: "response.output_item.added", item: flatItem })}\n\n`,
      `event: response.completed\ndata: ${JSON.stringify(completed)}\n\n`,
    ].join("");
    const split = Math.floor(frames.length / 2);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(frames.slice(0, split)));
        controller.enqueue(new TextEncoder().encode(frames.slice(split)));
        controller.close();
      },
    });
    const streamed = await restoreNamespacedResponse(
      new Response(stream, { headers: { "content-type": "text/event-stream" } }),
      names,
    );
    const text = await streamed.text();
    assert.doesNotMatch(text, /mcp__model_upgrade__request_model_upgrade/);
    const items = text
      .split("\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => JSON.parse(line.slice(6)) as Record<string, unknown>);
    assert.deepEqual(items[0]!.item, restoredItem);
    assert.deepEqual((items[1]!.response as { output: unknown[] }).output[0], restoredItem);
    assert.match(text, /^event: response.output_item.added$/m);

    const json = await restoreNamespacedResponse(Response.json({ output: [flatItem] }), names);
    assert.deepEqual(await json.json(), { output: [restoredItem] });
    const failed = new Response("bad", { status: 400 });
    assert.equal(await restoreNamespacedResponse(failed, names), failed);
  });
});

describe("gateway decode of namespaced tools", () => {
  it("presents each namespace member as its own function with its schema", async () => {
    const decoded = decodeGatewayRequest("openai-responses", body);
    assert.deepEqual(Object.keys(decoded.tools).sort(), [
      "exec_command",
      "mcp__model_upgrade__request_model_upgrade",
    ]);
    const tool = decoded.tools.mcp__model_upgrade__request_model_upgrade!;
    assert.equal(tool.description, "Ask for a stronger model.");
    const schema = await (tool.inputSchema as { jsonSchema: unknown }).jsonSchema;
    assert.deepEqual(schema, UPGRADE_SCHEMA);
    assert.deepEqual(decoded.toolChoice, {
      type: "tool",
      toolName: "mcp__model_upgrade__request_model_upgrade",
    });
    const parts: Array<{ type: string; toolName?: string }> = decoded.messages.flatMap((message) =>
      Array.isArray(message.content)
        ? (message.content as Array<{ type: string; toolName?: string }>)
        : [],
    );
    const call = parts.find((part) => part.type === "tool-call");
    assert.equal(call?.toolName, "mcp__model_upgrade__request_model_upgrade");
  });

  it("adds tools loaded through tool_search_output", () => {
    const decoded = decodeGatewayRequest("openai-responses", {
      input: [
        { type: "message", role: "user", content: "hi" },
        { type: "tool_search_output", tools: [upgradeNamespace] },
      ],
      tools: [],
    });
    assert.deepEqual(Object.keys(decoded.tools), ["mcp__model_upgrade__request_model_upgrade"]);
  });

  it("merges a root oneOf into one object schema for translated providers", async () => {
    const decoded = decodeGatewayRequest("openai-responses", {
      input: "hi",
      tools: [
        {
          type: "function",
          name: "record_metric",
          parameters: {
            type: "object",
            properties: {},
            oneOf: [
              {
                type: "object",
                properties: {
                  action: { type: "string", enum: ["score"] },
                  value: { type: "number" },
                  id: { type: "string" },
                },
                required: ["action", "value", "id"],
              },
              {
                type: "object",
                properties: {
                  action: { type: "string", enum: ["note"] },
                  note: { type: "string" },
                  id: { type: "string" },
                },
                required: ["action", "note", "id"],
              },
            ],
          },
        },
      ],
    });
    const schema = (await (decoded.tools.record_metric!.inputSchema as { jsonSchema: unknown })
      .jsonSchema) as Record<string, any>;
    assert.equal(schema.oneOf, undefined);
    assert.equal(schema.type, "object");
    assert.deepEqual(schema.properties.action.enum, ["score", "note"]);
    assert.deepEqual(Object.keys(schema.properties).sort(), ["action", "id", "note", "value"]);
    assert.deepEqual(schema.required.sort(), ["action", "id"]);
  });
});

describe("namespaced custom tools", () => {
  const request = {
    input: [
      { type: "custom_tool_call", call_id: "a", namespace: "fs", name: "patch", input: "x" },
      { type: "custom_tool_call_output", call_id: "a", output: "ok" },
    ],
    tools: [{ type: "namespace", name: "fs", tools: [{ type: "custom", name: "patch" }] }],
    tool_choice: { type: "custom", namespace: "fs", name: "patch" },
  };

  it("flattens and restores their calls and choices like function tools", () => {
    const names = namespacedToolNames(request)!;
    const flat = flattenNamespacedRequest(request, names);
    const [call] = flat.input as Array<Record<string, unknown>>;
    assert.equal(call!.name, "fs__patch");
    assert.equal(call!.namespace, undefined);
    assert.deepEqual(flat.tool_choice, { type: "custom", name: "fs__patch" });
    assert.deepEqual(
      restoreNamespacedResponsesEvent({ type: "response.output_item.done", item: call }, names),
      { type: "response.output_item.done", item: { ...call, namespace: "fs", name: "patch" } },
    );
  });

  it("decodes them under their flat names", () => {
    const decoded = decodeGatewayRequest("openai-responses", request);
    assert.deepEqual([...decoded.customTools], ["fs__patch"]);
    assert.deepEqual(decoded.toolChoice, { type: "tool", toolName: "fs__patch" });
    assert.equal(decoded.names?.memberByFlat.get("fs__patch")?.name, "patch");
  });
});

describe("client tool search for models without it", () => {
  const toolSearch = {
    type: "tool_search",
    execution: "client",
    description: "Searches deferred tools.",
    parameters: {
      type: "object",
      properties: { query: { type: "string" }, limit: { type: "number" } },
      required: ["query"],
    },
  };
  const peopleNamespace = {
    type: "namespace",
    name: "mcp__people",
    tools: [
      {
        type: "function",
        name: "people_search",
        description: "Find people.",
        parameters: { type: "object", properties: { query: { type: "string" } } },
      },
    ],
  };
  const searched = {
    input: [
      { type: "message", role: "user", content: "list racetrac folks" },
      {
        type: "tool_search_call",
        id: "tsc_1",
        call_id: "call_s",
        status: "completed",
        execution: "client",
        arguments: { query: "people" },
      },
      {
        type: "tool_search_output",
        id: "tso_1",
        call_id: "call_s",
        status: "completed",
        execution: "client",
        tools: [peopleNamespace],
      },
    ],
    tools: [toolSearch],
  };

  it("offers tool_search as a function and loaded tools as callable functions", () => {
    const names = namespacedToolNames(searched)!;
    assert.ok(names);
    const flat = flattenNamespacedRequest(searched, names);
    const tools = flat.tools as Array<Record<string, unknown>>;
    assert.deepEqual(tools[0], {
      type: "function",
      name: "tool_search",
      description: "Searches deferred tools.",
      parameters: toolSearch.parameters,
    });
    assert.equal(tools[1]!.name, "mcp__people__people_search");
    assert.equal(tools[1]!.description, "Find people.");
    const input = flat.input as Array<Record<string, unknown>>;
    assert.deepEqual(input[1], {
      type: "function_call",
      call_id: "call_s",
      name: "tool_search",
      arguments: '{"query":"people"}',
    });
    assert.equal(input[2]!.type, "function_call_output");
    assert.equal(input[2]!.call_id, "call_s");
    assert.match(String(input[2]!.output), /mcp__people__people_search/);
    const decoded = decodeGatewayRequest("openai-responses", searched);
    assert.deepEqual(Object.keys(decoded.tools).sort(), [
      "mcp__people__people_search",
      "tool_search",
    ]);
  });

  it("returns a tool_search function call to Codex as a client tool_search_call", async () => {
    const names = namespacedToolNames(searched)!;
    const call = {
      type: "function_call",
      id: "fc_9",
      call_id: "call_9",
      name: "tool_search",
      arguments: '{"query":"people","limit":5}',
      status: "completed",
    };
    assert.deepEqual(
      restoreNamespacedResponsesEvent({ type: "response.output_item.done", item: call }, names),
      {
        type: "response.output_item.done",
        item: {
          type: "tool_search_call",
          id: "fc_9",
          call_id: "call_9",
          status: "completed",
          execution: "client",
          arguments: { query: "people", limit: 5 },
        },
      },
    );
    const frames = [
      {
        type: "response.output_item.added",
        output_index: 0,
        item: { ...call, arguments: "", status: "in_progress" },
      },
      {
        type: "response.function_call_arguments.delta",
        item_id: "fc_9",
        output_index: 0,
        delta: call.arguments,
      },
      {
        type: "response.function_call_arguments.done",
        item_id: "fc_9",
        output_index: 0,
        arguments: call.arguments,
      },
      { type: "response.output_item.done", output_index: 0, item: call },
    ]
      .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
      .join("");
    const restored = await restoreNamespacedResponse(
      new Response(frames, { headers: { "content-type": "text/event-stream" } }),
      names,
    );
    const events = (await restored.text())
      .split("\n")
      .filter((line) => line.startsWith("data: "))
      .map((line) => JSON.parse(line.slice(6)) as Record<string, any>);
    assert.deepEqual(
      events.map((event) => event.type),
      ["response.output_item.added", "response.output_item.done"],
    );
    assert.equal(events[0]!.item.type, "tool_search_call");
    assert.deepEqual(events[0]!.item.arguments, {});
    assert.deepEqual(events[1]!.item.arguments, { query: "people", limit: 5 });
  });
});
