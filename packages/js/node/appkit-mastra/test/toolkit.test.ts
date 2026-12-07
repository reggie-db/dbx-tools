import assert from "node:assert/strict";
import { Plugin, type BasePluginConfig, type PluginManifest } from "@databricks/appkit";
import type { AgentToolDefinition, ToolkitEntry } from "@databricks/appkit/beta";
import { createTestPluginContext } from "@databricks/appkit/testing";
import type { AgentToolExecutionContext } from "@dbx-tools/appkit";
import { logger } from "@dbx-tools/shared-core";
import { TOOL_PROGRESS_PART_TYPE } from "@dbx-tools/shared-mastra";
import { MASTRA_RESOURCE_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { ToolStream, type Tool } from "@mastra/core/tools";
import { PostgresStore } from "@mastra/pg";
import { describe, it } from "vitest";

import { buildAgents, type MastraTools } from "../src/agents.ts";
import { createMemoryBuilder } from "../src/memory.ts";
import { MASTRA_ORIGIN_KEY } from "../src/request-context.ts";
import { MASTRA_RESOLVED_MODEL_KEY } from "../src/serving.ts";

interface RecordsPluginConfig extends BasePluginConfig {
  definitions?: AgentToolDefinition[];
  calls?: Array<{
    name: string;
    args: unknown;
    model?: string;
    origin?: string;
    resourceId?: string;
  }>;
}

class RecordsPlugin extends Plugin<RecordsPluginConfig> {
  static manifest = {
    name: "records",
    displayName: "Records",
    description: "Toolkit test fixture",
    stability: "ga",
    resources: { required: [], optional: [] },
  } satisfies PluginManifest<"records">;

  getAgentTools() {
    return this.config.definitions ?? [];
  }

  async executeAgentTool(
    name: string,
    args: unknown,
    _signal?: AbortSignal,
    context?: AgentToolExecutionContext,
  ) {
    this.config.calls?.push({
      name,
      args,
      model: context?.model,
      origin: context?.origin,
      resourceId: context?.resourceId,
    });
    await context?.writeProgress?.(
      {
        type: "tool_status",
        status: "working",
        message: "Looking up record",
      },
      { transient: true },
    );
    return args;
  }
}

class MemoryToolkitPlugin extends Plugin {
  static manifest = {
    name: "memory",
    displayName: "Memory",
    description: "Async toolkit test fixture",
    stability: "ga",
    resources: { required: [], optional: [] },
  } satisfies PluginManifest<"memory">;

  async toolkit(): Promise<Record<string, ToolkitEntry>> {
    return {
      save: {
        __toolkitRef: true,
        pluginName: "memory",
        localName: "save",
        def: {
          name: "save",
          description: "Save memory",
          parameters: {
            type: "object",
            properties: { value: { type: "string" } },
            required: ["value"],
          },
          annotations: { effect: "write" },
        },
        annotations: { effect: "write" },
      },
    };
  }

  async executeAgentTool(_name: string, args: unknown) {
    return args;
  }
}

describe("AppKit toolkit adaptation", () => {
  it("adapts native ToolProvider definitions with options and context", async () => {
    const calls: NonNullable<RecordsPluginConfig["calls"]> = [];
    const definitions: AgentToolDefinition[] = [
      {
        name: "lookup",
        description: "Look up a record",
        parameters: {
          type: "object",
          properties: { id: { type: "string" } },
          required: ["id"],
          additionalProperties: false,
        },
        annotations: { effect: "read", requiresUserContext: true },
      },
      {
        name: "update",
        description: "Update a record",
        parameters: {
          type: "object",
          properties: { id: { type: "string" } },
          required: ["id"],
          additionalProperties: false,
        },
        annotations: { effect: "write", requiresUserContext: true },
      },
    ];
    const fixture = createTestPluginContext();
    await fixture.attach(new RecordsPlugin({ definitions, calls }));
    let tools: MastraTools = {};

    await buildAgents({
      config: {
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools: async (plugins) => {
              tools = await plugins.records!.toolkit({
                only: ["lookup"],
                rename: { lookup: "find_record" },
              });
              return tools;
            },
          },
        },
      },
      context: fixture.ctx,
      memoryBuilder: createMemoryBuilder({}),
      log: logger("test/toolkit"),
    });

    assert.deepEqual(Object.keys(tools), ["find_record"]);
    const tool = tools.find_record as Tool;
    assert.equal(tool.description, "Look up a record");
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_RESOURCE_ID_KEY, "resource-7");
    requestContext.set(MASTRA_RESOLVED_MODEL_KEY, "databricks-gpt-6-1-sol");
    requestContext.set(MASTRA_ORIGIN_KEY, "https://dbx-tools-demo.example.databricksapps.com");
    const progress: unknown[] = [];
    assert.ok(tool.execute);
    await tool.execute(
      { id: "record-1" },
      {
        agent: {
          agentId: "analyst",
          toolCallId: "tool-7",
          messages: [],
          suspend: async () => {},
        },
        requestContext,
        writer: new ToolStream(
          { prefix: "tool", callId: "tool-7", name: "find_record", runId: "run-7" },
          async (part) => {
            progress.push(part);
          },
        ),
      },
    );
    assert.deepEqual(calls, [
      {
        name: "lookup",
        args: { id: "record-1" },
        model: "databricks-gpt-6-1-sol",
        origin: "https://dbx-tools-demo.example.databricksapps.com",
        resourceId: "resource-7",
      },
    ]);
    assert.deepEqual(progress, [
      {
        type: TOOL_PROGRESS_PART_TYPE,
        transient: true,
        data: {
          toolCallId: "tool-7",
          event: {
            type: "tool_status",
            status: "working",
            message: "Looking up record",
          },
        },
      },
    ]);
  });

  it("awaits asynchronous toolkit providers without gating routine writes", async () => {
    const fixture = createTestPluginContext();
    await fixture.attach(new MemoryToolkitPlugin({}));
    let tools: MastraTools = {};

    await buildAgents({
      config: {
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools: async (plugins) => {
              tools = await plugins.memory!.toolkit();
              return tools;
            },
          },
        },
      },
      context: fixture.ctx,
      memoryBuilder: createMemoryBuilder({}),
      log: logger("test/toolkit"),
    });

    assert.notEqual((tools.save as Tool).requireApproval, true);
  });

  it("requires approval for explicit destructive annotations", async (test) => {
    const storage = new PostgresStore({
      id: "toolkit-approval",
      connectionString: "postgresql://127.0.0.1:1/test",
    });
    test.onTestFinished(() => storage.close());
    const memoryBuilder = createMemoryBuilder({});
    memoryBuilder.instanceStorage = () => storage;
    const fixture = createTestPluginContext();
    await fixture.attach(
      new RecordsPlugin({
        definitions: [
          {
            name: "delete",
            description: "Delete a record",
            parameters: { type: "object" },
            annotations: { destructive: true },
          },
          {
            name: "remove",
            description: "Remove a record",
            parameters: { type: "object" },
            annotations: { effect: "destructive" },
          },
        ],
      }),
    );
    let tools: MastraTools = {};

    await buildAgents({
      config: {
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools: async (plugins) => {
              tools = await plugins.records!.toolkit();
              return tools;
            },
          },
        },
      },
      context: fixture.ctx,
      memoryBuilder,
      log: logger("test/toolkit"),
    });

    assert.equal((tools["records.delete"] as Tool).requireApproval, true);
    assert.equal((tools["records.remove"] as Tool).requireApproval, true);
  });
});
