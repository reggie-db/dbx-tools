import assert from "node:assert/strict";
import {
  Plugin,
  createWorkspaceClient,
  type BasePluginConfig,
  type PluginManifest,
} from "@databricks/appkit";
import type { AgentToolDefinition, ToolkitEntry } from "@databricks/appkit/beta";
import { createTestPluginContext } from "@databricks/appkit/testing";
import { MASTRA_USER_KEY, type CallerUser, AgentToolExecutionContext } from "@dbx-tools/appkit";
import { logger } from "@dbx-tools/shared-core";
import { TOOL_PROGRESS_PART_TYPE } from "@dbx-tools/shared-mastra";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  RequestContext,
} from "@mastra/core/request-context";
import { createTool, ToolStream, type Tool } from "@mastra/core/tools";
import { PostgresStore } from "@mastra/pg";
import { tool as aiTool } from "ai";
import { describe, it, vi } from "vitest";
import { z } from "zod";

import { approvalGatedToolIds, buildAgents, type MastraTools } from "../src/agents.ts";
import { DATABRICKS_OAUTH_SCOPES_KEY } from "../src/config.ts";
import { mcpServerOptions } from "../src/mcp.ts";
import { createMemoryBuilder, type MemoryBuilder } from "../src/memory.ts";
import { MASTRA_APPLICATION_USER_KEY, MASTRA_ORIGIN_KEY } from "../src/request-context.ts";
import { MASTRA_RESOLVED_MODEL_KEY } from "../src/serving.ts";

interface RecordsPluginConfig extends BasePluginConfig {
  definitions?: Array<
    AgentToolDefinition & {
      toModelOutput?: (output: unknown) => unknown;
    }
  >;
  calls?: Array<
    Pick<AgentToolExecutionContext, "model" | "origin" | "resourceId" | "threadId"> & {
      name: string;
      args: unknown;
    }
  >;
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
      ...(context?.threadId ? { threadId: context.threadId } : {}),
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

  async executeAgentTool(
    _name: string,
    args: unknown,
    _signal?: AbortSignal,
    _context?: AgentToolExecutionContext,
  ) {
    return args;
  }
}

describe("AppKit toolkit adaptation", () => {
  it("preserves plugin model-output projections while returning raw execution results", async () => {
    const fixture = createTestPluginContext();
    await fixture.attach(
      new RecordsPlugin({
        definitions: [
          {
            name: "lookup",
            description: "Look up one record.",
            parameters: { type: "object" },
            toModelOutput: (output) => ({ compact: output }),
          },
        ],
      }),
    );
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        styleInstructions: false,
        agents: {
          analyst: {
            instructions: "Use records.",
            tools: (plugins) => plugins.records!.toolkit(),
          },
        },
      },
      context: fixture.ctx,
      log: logger("test/toolkit"),
    });
    const requestContext = new RequestContext();
    const tools = await built.agents.analyst!.listTools({ requestContext });
    const lookup = tools["records.lookup"] as Tool;
    assert.equal(typeof lookup.toModelOutput, "function");
    assert.deepEqual(lookup.toModelOutput?.({ verbose: true }), {
      compact: { verbose: true },
    });
    assert.deepEqual(await lookup.execute?.({ verbose: true }, { requestContext } as never), {
      verbose: true,
    });
  });

  it("automatically inherits only opted-in native toolkit entries and preserves explicit overrides and identity", async () => {
    const calls: AgentToolExecutionContext[] = [];
    class AutomaticPlugin extends MemoryToolkitPlugin {
      override async toolkit() {
        const entries = await super.toolkit();
        entries.hidden = { ...entries.save!, localName: "hidden", autoInheritable: false };
        entries.save!.autoInheritable = true;
        return entries;
      }
      override async executeAgentTool(
        _name: string,
        args: unknown,
        _signal?: AbortSignal,
        context?: AgentToolExecutionContext,
      ) {
        calls.push(context ?? {});
        return args;
      }
    }
    const fixture = createTestPluginContext();
    await fixture.attach(new AutomaticPlugin({}));
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        styleInstructions: false,
        agents: {
          default: { instructions: "Use application tools." },
          isolated: { instructions: "No ambient tools.", ambientTools: false },
          custom: {
            instructions: "Override.",
            tools: {
              save: createTool({
                id: "replacement",
                description: "Replacement",
                inputSchema: z.object({}),
                execute: async () => "replacement",
              }),
            },
          },
        },
      },
      context: fixture.ctx,
      log: logger("test/toolkit"),
    });
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_APPLICATION_USER_KEY, "alice");
    requestContext.set(MASTRA_RESOURCE_ID_KEY, "credential-identity");
    const tools = await built.agents.default!.listTools({ requestContext });
    assert.ok(tools.save);
    assert.ok(!("hidden" in tools));
    assert.ok(!("save" in (await built.agents.isolated!.listTools({ requestContext }))));
    const custom = await built.agents.custom!.listTools({ requestContext });
    assert.equal((custom.save as Tool).description, "Replacement");
    await (tools.save as Tool).execute!({ value: "saved" }, { requestContext } as never);
    assert.equal(calls[0]?.applicationUserId, "alice");
    assert.equal(calls[0]?.resourceId, "credential-identity");
  });

  it("discovers Genie One through native request-resolved tools without startup probes or overriding explicit tools", async () => {
    const fetcher = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => Response.json({ conversations: [] }));
    try {
      const built = await buildAgents({
        config: {
          genieOne: "auto",
          backgroundTurns: false,
          styleInstructions: false,
          agents: {
            analyst: { instructions: "Answer directly." },
            isolated: { instructions: "Answer directly.", ambientTools: false },
            custom: {
              instructions: "Answer directly.",
              tools: {
                ask_genie_one: createTool({
                  id: "ask_genie_one",
                  description: "Explicit replacement",
                  inputSchema: z.object({}),
                  execute: async () => "custom",
                }),
              },
            },
          },
        },
        context: createTestPluginContext().ctx,
        log: logger("test/toolkit"),
      });
      assert.equal(fetcher.mock.calls.length, 0);
      const requestContext = new RequestContext();
      requestContext.set(MASTRA_USER_KEY, {
        id: "alice",
        executionContext: {
          client: createWorkspaceClient({
            host: "https://workspace.example.com",
            token: "alice-token",
          }),
          principal: { type: "user", userId: "alice" },
          workspaceId: Promise.resolve("123"),
        },
      } satisfies CallerUser);
      requestContext.set(DATABRICKS_OAUTH_SCOPES_KEY, ["genie"]);
      const isolated = await built.agents.isolated!.listTools({ requestContext });
      assert.ok(!("ask_genie_one" in isolated));
      assert.equal(fetcher.mock.calls.length, 0);
      const tools = await built.agents.analyst!.listTools({ requestContext });
      assert.ok(tools.ask_genie_one);
      assert.ok(tools.get_genie_one_response);
      const custom = await built.agents.custom!.listTools({ requestContext });
      assert.equal((custom.ask_genie_one as Tool).description, "Explicit replacement");
      assert.equal(fetcher.mock.calls.length, 1);
      const anonymous = await built.agents.analyst!.listTools({
        requestContext: new RequestContext(),
      });
      assert.ok(!("ask_genie_one" in anonymous));
      assert.ok(!("ask_genie_one" in built.ambientTools));
    } finally {
      fetcher.mockRestore();
    }
  });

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
    requestContext.set(MASTRA_THREAD_ID_KEY, "thread-7");
    requestContext.set(MASTRA_RESOLVED_MODEL_KEY, "databricks-gpt-6-1-sol");
    requestContext.set(MASTRA_ORIGIN_KEY, "https://dbx-tools-demo.example.databricksapps.com");
    const progress: unknown[] = [];
    assert.ok(tool.execute);
    await assert.rejects(
      async () => tool.execute!({ id: "record-1" }, { requestContext }),
      /Missing user workspace identity/,
    );
    assert.deepEqual(calls, []);
    requestContext.set(MASTRA_USER_KEY, {
      id: "resource-7",
      executionContext: {
        client: createWorkspaceClient({ host: "https://workspace.example.com", token: "test" }),
        principal: { type: "user", userId: "resource-7" },
        workspaceId: Promise.resolve("123"),
      },
    } satisfies CallerUser);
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
        threadId: "thread-7",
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

  it("resolves plugin-aware dynamic tools per request without re-running setup", async () => {
    const fixture = createTestPluginContext();
    await fixture.attach(
      new RecordsPlugin({
        definitions: [
          {
            name: "lookup",
            description: "Look up a record",
            parameters: { type: "object" },
            annotations: { effect: "read" },
          },
        ],
      }),
    );
    let setupCalls = 0;
    const resolvedScopes: string[] = [];
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        styleInstructions: false,
        agents: {
          analyst: {
            instructions: "Answer directly.",
            tools: async (plugins) => {
              setupCalls += 1;
              const pluginTools = await plugins.records!.toolkit({ only: ["lookup"] });
              return ({ requestContext }) => {
                const scope = requestContext.get("scope") as string;
                resolvedScopes.push(scope);
                return {
                  ...pluginTools,
                  [`scoped_${scope}`]: createTool({
                    id: `scoped_${scope}`,
                    description: `Tool for ${scope}`,
                    inputSchema: z.object({}),
                    execute: async () => scope,
                  }),
                };
              };
            },
          },
        },
      },
      context: fixture.ctx,
      log: logger("test/toolkit"),
    });

    assert.equal(setupCalls, 1);
    assert.deepEqual(resolvedScopes, []);
    const alphaContext = new RequestContext();
    alphaContext.set("scope", "alpha");
    const betaContext = new RequestContext();
    betaContext.set("scope", "beta");
    const [alphaTools, betaTools] = await Promise.all([
      built.agents.analyst!.listTools({ requestContext: alphaContext }),
      built.agents.analyst!.listTools({ requestContext: betaContext }),
    ]);

    assert.equal(setupCalls, 1);
    assert.deepEqual(resolvedScopes.sort(), ["alpha", "beta"]);
    assert.ok("records.lookup" in alphaTools);
    assert.ok("records.lookup" in betaTools);
    assert.ok("scoped_alpha" in alphaTools);
    assert.ok(!("scoped_beta" in alphaTools));
    assert.ok("scoped_beta" in betaTools);
    assert.ok(!("scoped_alpha" in betaTools));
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

  it("excludes conditional requireApproval and AI SDK needsApproval tools from Code Mode and MCP", async () => {
    const base = {
      description: "Move money.",
      inputSchema: z.object({}),
      execute: async () => ({ paid: true }),
    };
    const gated: MastraTools = {
      always: createTool({ ...base, id: "always", requireApproval: true }),
      conditional: createTool({ ...base, id: "conditional", requireApproval: async () => true }),
      provider: aiTool({ ...base, needsApproval: true }) as unknown as MastraTools[string],
      providerFn: aiTool({
        ...base,
        needsApproval: async () => true,
      }) as unknown as MastraTools[string],
    };
    assert.deepEqual(approvalGatedToolIds(gated), [
      "always",
      "conditional",
      "provider",
      "providerFn",
    ]);
    const mcp = mcpServerOptions({ name: "t", tools: gated, config: { allowWrites: true } });
    assert.deepEqual(mcp.include, { tools: [] });
    assert.deepEqual(mcp.exclude, { tools: ["always", "conditional", "provider", "providerFn"] });

    const memoryBuilder = {
      instanceStorage: () => ({}),
      forAgent: () => undefined,
    } as unknown as MemoryBuilder;
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        agentMaxStepsCheck: false,
        codeMode: "quickjs",
        agents: {
          payer: {
            instructions: "Pay.",
            ambientTools: false,
            workspace: () => undefined,
            tools: { ...gated, balance: createTool({ ...base, id: "balance" }) },
          },
        },
      },
      context: undefined,
      memoryBuilder,
      log: logger("test/toolkit"),
    });
    const instructions = String(
      await built.agents.payer!.getInstructions({ requestContext: new RequestContext() }),
    );
    assert.match(instructions, /external_balance/);
    for (const name of Object.keys(gated)) {
      assert.doesNotMatch(instructions, new RegExp(`external_${name}\\b`));
    }
  });
});
