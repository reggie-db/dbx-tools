import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { isRecord, logger } from "@dbx-tools/shared-core";
import {
  TOOL_PROGRESS_PART_TYPE,
  ToolProgressPartDataSchema,
  AgentStatusPartDataSchema,
} from "@dbx-tools/shared-mastra";
import { Agent } from "@mastra/core/agent";
import { createDurableAgent } from "@mastra/core/agent/durable";
import { convertMessages } from "@mastra/core/agent/message-list";
import { Mastra } from "@mastra/core/mastra";
import { SkillSearchProcessor, ToolSearchProcessor } from "@mastra/core/processors";
import { InMemoryStore } from "@mastra/core/storage";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool } from "@mastra/core/tools";
import { Workspace, LocalFilesystem, createSkillTools } from "@mastra/core/workspace";
import { Memory } from "@mastra/memory";
import { z } from "zod";
import { buildAgents } from "../index.ts";
import {
  builtinToolPresentation,
  buildToolPresentationProcessor,
} from "../src/_tool-presentation.ts";

describe("native built-in presentation", () => {
  it("labels only successful positive safe counts, preserving failure and partial evidence", () => {
    for (const count of [1, 5]) {
      assert.equal(
        builtinToolPresentation("load_tool", { success: true, loadedCount: count })?.label,
        `Loaded ${count} tool${count === 1 ? "" : "s"}`,
      );
    }
    for (const loadedCount of [0, -1, 1.5, "5", undefined, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      assert.equal(
        builtinToolPresentation("load_tool", { success: true, loadedCount })?.label,
        "Load Tool",
      );
    }
    assert.equal(
      builtinToolPresentation("load_tool", { success: false, loadedCount: 5 })?.status,
      "error",
    );
    assert.equal(
      builtinToolPresentation("load_tool", { success: false, loadedCount: "invalid" })?.status,
      "error",
    );
    assert.equal(
      builtinToolPresentation("load_tool", { success: true, loadedCount: 5, notFound: ["missing"] })
        ?.status,
      "warning",
    );
    assert.equal(builtinToolPresentation("other", { success: true, loadedCount: 5 }), undefined);
    assert.equal(builtinToolPresentation("load_tool")?.label, "Load Tool");
  });
  it("distinguishes search, auto-load, empty-loaded and skill families without parsing prose", () => {
    const results = [{ name: "first", description: "Native", score: 1 }];
    assert.equal(builtinToolPresentation("search_tools", { results })?.label, "Found 1 tool");
    assert.equal(
      builtinToolPresentation("search_tools", { results, loaded: ["first"] })?.label,
      "Loaded 1 tool",
    );
    assert.equal(
      builtinToolPresentation("search_tools", { results, loaded: [] })?.label,
      "No tools loaded",
    );
    assert.equal(builtinToolPresentation("search_tools", { results: [] })?.label, "No tools found");
    assert.equal(builtinToolPresentation("search_skills", { results })?.label, "Found 1 skill");
    assert.equal(
      builtinToolPresentation("search_skills", { results: [] })?.label,
      "No skills found",
    );
    for (const message of ["Loaded", "Already loaded"]) {
      assert.deepEqual(
        builtinToolPresentation("load_skill", { success: true, skillName: "slides", message }),
        { kind: "skill", label: "Skill ready", detail: "slides", details: "none" },
      );
    }
    for (const name of ["skill", "skill_search", "skill_read"]) {
      assert.equal(builtinToolPresentation(name, "File not found")?.status, undefined);
    }
    assert.equal(
      builtinToolPresentation("load_skill", { success: false, message: "Missing file" })?.status,
      "error",
    );
  });
  it("degrades malformed semantic fields without changing native boundary defaults or unknown stripping", () => {
    const parsed = ToolProgressPartDataSchema.parse({
      toolCallId: "c",
      extra: true,
      event: {
        type: "tool_status",
        status: "running",
        message: "Native",
        presentation: { kind: "unknown" },
        extra: true,
      },
    });
    assert.equal(parsed.event.type === "tool_status" && parsed.event.presentation, undefined);
    assert.equal("extra" in parsed, false);
    assert.equal("extra" in parsed.event, false);
    assert.equal(
      AgentStatusPartDataSchema.parse({
        id: "a",
        label: "Setup",
        status: "running",
        presentation: { kind: "setup" },
      }).presentation?.kind,
      "setup",
    );
  });
  it("runs native tool search/loading through durable processors and reloads one unchanged result with semantic metadata", async () => {
    let step = 0;
    const model = new MastraLanguageModelV2Mock({
      doStream: async () => ({
        stream: new ReadableStream({
          start(controller) {
            controller.enqueue({ type: "stream-start", warnings: [] });
            if (step++ === 0) {
              controller.enqueue({
                type: "tool-call",
                toolName: "load_tool",
                toolCallId: "load-batch",
                input: JSON.stringify({ toolNames: ["read", "write"] }),
              });
            } else {
              controller.enqueue({ type: "text-start", id: "answer" });
              controller.enqueue({ type: "text-delta", id: "answer", delta: "Ready." });
              controller.enqueue({ type: "text-end", id: "answer" });
            }
            controller.enqueue({
              type: "finish",
              finishReason: step === 1 ? "tool-calls" : "stop",
              usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            });
            controller.close();
          },
        }),
      }),
    });
    const storage = new InMemoryStore();
    const memory = new Memory({ storage, options: { generateTitle: false, lastMessages: 10 } });
    const tool = (id: string) =>
      createTool({
        id,
        description: id,
        inputSchema: z.object({}),
        execute: async () => ({ ok: true }),
      });
    const agent = createDurableAgent({
      agent: new Agent({
        id: "presentation",
        name: "presentation",
        instructions: "Load tools.",
        model,
        memory,
        inputProcessors: [
          new ToolSearchProcessor({ tools: { read: tool("read"), write: tool("write") } }),
        ],
        outputProcessors: [buildToolPresentationProcessor(logger("test/presentation"))],
      }),
    });
    const mastra = new Mastra({ agents: { presentation: agent }, storage, logger: false });
    const response = await mastra.getAgent("presentation").stream("Load read and write.", {
      memory: { thread: "presentation-thread", resource: "owner" },
      maxSteps: 3,
    });
    const chunks = [];
    for await (const chunk of response.fullStream) chunks.push(chunk);
    const history = await memory.recall({ threadId: "presentation-thread", resourceId: "owner" });
    const ui = convertMessages(JSON.parse(JSON.stringify(history.messages))).to("AIV5.UI");
    const metadata = ui
      .flatMap((message) => message.parts ?? [])
      .filter((part) => part.type === TOOL_PROGRESS_PART_TYPE)
      .map((part) => ToolProgressPartDataSchema.parse("data" in part ? part.data : undefined));
    // Native custom writers persist append-only lifecycle snapshots, not id-based replacements.
    assert.deepEqual(
      metadata.map((part) => part.event.type === "tool_status" && part.event.presentation?.label),
      ["Load Tool", "Loaded 2 tools"],
    );
    const emitted = chunks.filter((chunk) => chunk.type === TOOL_PROGRESS_PART_TYPE);
    assert.equal(emitted.length, 2);
    const call = history.messages
      .flatMap((message) => message.content.parts)
      .find(
        (part) =>
          part.type === "tool-invocation" && part.toolInvocation.toolCallId === "load-batch",
      );
    assert.ok(call?.type === "tool-invocation" && call.toolInvocation.state === "result");
    assert.ok(isRecord(call.toolInvocation.result));
    assert.equal(call.toolInvocation.result.loadedCount, 2);
    assert.deepEqual(call.toolInvocation.result.loaded, ["read", "write"]);
    assert.ok(chunks.length > 0);
  });
});

/** Native Agent, tool processors, durable execution and memory; no fake execution layer. */
async function nativeFixture(
  toolName: string,
  input: unknown,
  processors: ConstructorParameters<typeof Agent>[0]["inputProcessors"],
  tools?: ConstructorParameters<typeof Agent>[0]["tools"],
) {
  let step = 0;
  const model = new MastraLanguageModelV2Mock({
    doStream: async () => ({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ type: "stream-start", warnings: [] });
          if (step++ === 0) {
            controller.enqueue({
              type: "tool-call",
              toolName,
              toolCallId: "native-call",
              input: JSON.stringify(input),
            });
          } else {
            controller.enqueue({ type: "text-start", id: "answer" });
            controller.enqueue({ type: "text-delta", id: "answer", delta: "Done." });
            controller.enqueue({ type: "text-end", id: "answer" });
          }
          controller.enqueue({
            type: "finish",
            finishReason: step === 1 ? "tool-calls" : "stop",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          });
          controller.close();
        },
      }),
    }),
  });
  const storage = new InMemoryStore();
  const memory = new Memory({ storage, options: { generateTitle: false, lastMessages: 10 } });
  const durable = createDurableAgent({
    agent: new Agent({
      id: "native",
      name: "native",
      instructions: "Use the requested tool.",
      model,
      memory,
      tools,
      inputProcessors: processors,
      outputProcessors: [buildToolPresentationProcessor(logger("test/native"))],
    }),
  });
  const mastra = new Mastra({ agents: { native: durable }, storage, logger: false });
  const agent = mastra.getAgent("native");
  const read = async () => {
    const history = await memory.recall({ threadId: "native-thread", resourceId: "owner" });
    const parts = convertMessages(JSON.parse(JSON.stringify(history.messages)))
      .to("AIV5.UI")
      .flatMap((message) => message.parts ?? []);
    return {
      history,
      metadata: parts
        .filter((part) => part.type === TOOL_PROGRESS_PART_TYPE)
        .map((part) => ToolProgressPartDataSchema.parse("data" in part ? part.data : undefined)),
    };
  };
  return {
    agent,
    read,
    options: { memory: { thread: "native-thread", resource: "owner" }, maxSteps: 3 },
  };
}

describe("native registration and lifecycle", () => {
  it("registers exactly one presentation processor through the published agent factory", async () => {
    const built = await buildAgents({
      config: {
        backgroundTurns: false,
        styleInstructions: false,
        agents: { analyst: { instructions: "Answer directly." } },
      },
      context: undefined,
      log: logger("test/registration"),
    });
    const processors = await built.agents.analyst!.listConfiguredOutputProcessors();
    assert.equal(
      processors.filter((processor) => processor.id === "builtin-tool-presentation").length,
      1,
    );
  });
  it("retains failed native load evidence without a success count", async () => {
    const fixture = await nativeFixture("load_tool", { toolNames: ["missing"] }, [
      new ToolSearchProcessor({ tools: {} }),
    ]);
    const response = await fixture.agent.stream("Load missing.", fixture.options);
    for await (const _ of response.fullStream) {
      /* native stream drain */
    }
    const { metadata, history } = await fixture.read();
    const last = metadata.at(-1)?.event;
    assert.equal(last?.type === "tool_status" && last.presentation?.status, "error");
    assert.ok(
      history.messages
        .flatMap((message) => message.content.parts)
        .some(
          (part) =>
            part.type === "tool-invocation" &&
            part.toolInvocation.state === "result" &&
            isRecord(part.toolInvocation.result) &&
            part.toolInvocation.result.success === false,
        ),
    );
  });
  it("persists only the before label while approved work is suspended, then the after label on resume", async () => {
    const native = createTool({
      id: "read",
      description: "Read",
      inputSchema: z.object({}),
      execute: async () => ({ ok: true }),
    });
    const fixture = await nativeFixture("load_tool", { toolNames: ["read"] }, [
      new ToolSearchProcessor({ tools: { read: native } }),
    ]);
    const response = await fixture.agent.generate("Load read.", {
      ...fixture.options,
      requireToolApproval: true,
    });
    assert.equal(response.finishReason, "suspended");
    const suspended = await fixture.read();
    assert.deepEqual(
      suspended.metadata.map(
        (part) => part.event.type === "tool_status" && part.event.presentation?.label,
      ),
      ["Load Tool"],
    );
    assert.ok(response.runId);
    const resumed = await fixture.agent.approveToolCall({
      ...fixture.options,
      runId: response.runId,
      toolCallId: "native-call",
    });
    for await (const _ of resumed.fullStream) {
      /* native stream drain */
    }
    const finished = await fixture.read();
    assert.deepEqual(
      finished.metadata.map(
        (part) => part.event.type === "tool_status" && part.event.presentation?.label,
      ),
      ["Load Tool", "Loaded 1 tool"],
    );
  });
  it("uses real structured and text-returning native skill tools without changing their output", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-presentation-skills-"));
    await mkdir(join(root, "skills", "orders"), { recursive: true });
    await writeFile(
      join(root, "skills", "orders", "SKILL.md"),
      "---\nname: orders\ndescription: Read orders carefully.\n---\n# Orders\nUse complete periods.",
    );
    const workspace = new Workspace({
      filesystem: new LocalFilesystem({ basePath: root }),
      skills: ["skills"],
    });
    const processor = new SkillSearchProcessor({ workspace, blockingRefresh: true });
    try {
      await workspace.init();
      const fixture = await nativeFixture("load_skill", { skillName: "orders" }, [processor]);
      const response = await fixture.agent.stream("Load orders.", fixture.options);
      for await (const _ of response.fullStream) {
        /* native stream drain */
      }
      const { metadata } = await fixture.read();
      const last = metadata.at(-1)?.event;
      assert.equal(last?.type === "tool_status" && last.presentation?.label, "Skill ready");
      assert.ok(workspace.skills);
      const textFixture = await nativeFixture(
        "skill",
        { name: "orders" },
        [],
        createSkillTools(workspace.skills),
      );
      const textResponse = await textFixture.agent.stream("Read orders.", textFixture.options);
      for await (const _ of textResponse.fullStream) {
        /* native stream drain */
      }
      const text = await textFixture.read();
      const tool = text.history.messages
        .flatMap((message) => message.content.parts)
        .find((part) => part.type === "tool-invocation");
      assert.ok(tool?.type === "tool-invocation" && tool.toolInvocation.state === "result");
      assert.match(String(tool.toolInvocation.result), /Use complete periods/);
      assert.ok(
        text.metadata.every(
          (part) => part.event.type === "tool_status" && part.event.presentation?.kind === "skill",
        ),
      );
    } finally {
      processor.dispose();
      await workspace.destroy();
      await rm(root, { recursive: true, force: true });
    }
  });
});
