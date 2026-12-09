import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { buildAgents } from "@dbx-tools/appkit-mastra";
import { logger } from "@dbx-tools/shared-core";
import { MessageList, type Agent } from "@mastra/core/agent";
import { ToolSearchProcessor } from "@mastra/core/processors";
import { MASTRA_THREAD_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { resolveAgentSkills } from "@mastra/core/skills";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool, type Tool } from "@mastra/core/tools";
import { createSkillTools } from "@mastra/core/workspace";
import { slidesSkillMounts } from "../index.ts";
import { nativeInput, nativeOutput } from "./fixtures/native-contract.ts";

async function fixture(tools: Record<string, Tool> = {}) {
  const [mount] = slidesSkillMounts();
  assert.ok(mount);
  const skills = resolveAgentSkills([join(mount.root, "dbx-tools-slides")]);
  await skills.list();
  const built = await buildAgents({
    config: {
      backgroundTurns: false,
      agentMaxStepsCheck: false,
      styleInstructions: false,
      codeMode: "quickjs",
      workspaceSkills: false,
      genieOne: false,
      agents: {
        author: {
          instructions: "For presentations activate dbx-tools-slides. Do not invent aliases.",
          workspace: () => undefined,
          tools: { ...createSkillTools(skills), ...tools },
        },
      },
    },
    context: undefined,
    log: logger("test/slides-authoring"),
  });
  const agent = built.agents.author!;
  const requestContext = new RequestContext();
  requestContext.set(MASTRA_THREAD_ID_KEY, "authoring-fixture");
  const available = await agent.listTools({ requestContext });
  const codeMode = available.execute_typescript as Tool | undefined;
  assert.ok(codeMode?.execute);
  const executeCode = (code: string) =>
    codeMode.execute!({ code }, {
      requestContext,
      observe: {
        span: (_name: string, execute: () => unknown) => execute(),
        log: () => undefined,
      },
    } as never);
  return { agent, requestContext, executeCode, close: built.disconnectMcpClients };
}

async function searchStep(agent: Agent, requestContext: RequestContext) {
  const processor = (await agent.listConfiguredInputProcessors(requestContext)).find(
    (candidate): candidate is ToolSearchProcessor => candidate instanceof ToolSearchProcessor,
  );
  assert.ok(processor);
  return processor.processInputStep({
    requestContext,
    messageList: new MessageList(),
    messages: [],
    tools: await agent.listTools({ requestContext }),
    systemMessages: [],
    state: {},
    steps: [],
    stepNumber: 0,
    retryCount: 0,
    model: new MastraLanguageModelV2Mock({}),
    abort: () => {
      throw new Error("Unexpected processor abort");
    },
  });
}

async function codeExamples() {
  const [mount] = slidesSkillMounts();
  assert.ok(mount);
  const text = await readFile(join(mount.root, "dbx-tools-slides/references/batching.md"), "utf8");
  return [...text.matchAll(/```ts\n([\s\S]*?)\n```/g)].map((match) => match[1]!);
}

describe("published slides skill with native Mastra tools and Code Mode", () => {
  it("activates the actual packaged name and reads its references without missing-skill detours", async () => {
    const test = await fixture();
    try {
      const step = await searchStep(test.agent, test.requestContext);
      const loaded = await step.tools.load_tool!.execute!(
        {
          toolNames: ["skill", "skill_search", "skill_read"],
        },
        { requestContext: test.requestContext } as never,
      );
      assert.match(JSON.stringify(loaded), /"success":true/);
      const next = await searchStep(test.agent, test.requestContext);
      const activated = await (next.tools as Record<string, Tool>).skill!.execute!(
        { name: "dbx-tools-slides" },
        {
          requestContext: test.requestContext,
        } as never,
      );
      assert.match(String(activated), /Confirm the returned deck id before writes/);
      assert.doesNotMatch(String(activated), /not found/);
      const read = await (next.tools as Record<string, Tool>).skill_read!.execute!(
        {
          skillName: "dbx-tools-slides",
          path: "references/batching.md",
        },
        { requestContext: test.requestContext } as never,
      );
      assert.match(JSON.stringify(read), /Promise\.all/);
    } finally {
      await test.close();
    }
  });

  it("executes the published independent-read example with native generated names", async () => {
    const firstStarted = Promise.withResolvers<void>();
    const secondStarted = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const tools = {
      slides_deck_list: createTool({
        id: "slides_deck_list",
        description: "List decks",
        inputSchema: nativeInput("deck_list"),
        execute: async () => {
          firstStarted.resolve();
          await release.promise;
          return ["neutral"];
        },
      }),
      slides_deck_list_templates: createTool({
        id: "slides_deck_list_templates",
        description: "List templates",
        inputSchema: nativeInput("deck_list_templates"),
        execute: async () => {
          secondStarted.resolve();
          await release.promise;
          return ["editorial"];
        },
      }),
    };
    const test = await fixture(tools);
    try {
      const examples = await codeExamples();
      const pending = test.executeCode(examples[0]!);
      await Promise.all([firstStarted.promise, secondStarted.promise]);
      release.resolve();
      assert.deepEqual(await pending, {
        success: true,
        result: { decks: ["neutral"], templates: ["editorial"] },
        logs: [],
      });
    } finally {
      release.resolve();
      await test.close();
    }
  });

  it("executes the published same-slide batch and carries its returned revision", async () => {
    const calls: unknown[] = [];
    const test = await fixture({
      slides_deck_update_slide: createTool({
        id: "slides_deck_update_slide",
        description: "Update one native slide",
        inputSchema: nativeInput("deck_update_slide"),
        execute: async (input) => {
          calls.push(input);
          const value = nativeInput("deck_update_slide").parse(input);
          assert.ok(
            value &&
              typeof value === "object" &&
              "baseRevision" in value &&
              typeof value.baseRevision === "number",
          );
          return { revision: value.baseRevision + 1 };
        },
      }),
    });
    try {
      const examples = await codeExamples();
      const result = await test.executeCode(`const currentRevision = 7;\n${examples[2]}`);
      assert.deepEqual(result, { success: true, result: { revision: 9 }, logs: [] });
      assert.deepEqual(calls, [
        {
          slideId: "architecture",
          baseRevision: 7,
          mutations: [
            { op: "slide.set", slideId: "architecture", path: "/title", value: "Architecture" },
            {
              op: "slide.set",
              slideId: "architecture",
              path: "/notes",
              value: "Evidence: official source",
            },
          ],
        },
        {
          slideId: "scorecard",
          baseRevision: 8,
          mutations: [{ op: "slide.set", slideId: "scorecard", path: "/title", value: "Results" }],
        },
      ]);
    } finally {
      await test.close();
    }
  });
});

it("holds final validation behind a native revisioned write, then joins independent final checks", async () => {
  const committed = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const seen: string[] = [];
  const test = await fixture({
    slides_deck_update_slide: createTool({
      id: "slides_deck_update_slide",
      description: "Update bound slide",
      inputSchema: nativeInput("deck_update_slide"),
      execute: async () => {
        seen.push("write");
        committed.resolve();
        await release.promise;
        return { revision: 8 };
      },
    }),
    slides_deck_validate: createTool({
      id: "slides_deck_validate",
      description: "Validate bound deck",
      inputSchema: nativeInput("deck_validate"),
      execute: async () => {
        seen.push("validate");
        return { ok: true, revision: 8 };
      },
    }),
    slides_deck_lint: createTool({
      id: "slides_deck_lint",
      description: "Lint bound deck",
      inputSchema: nativeInput("deck_lint"),
      execute: async () => {
        seen.push("lint");
        return { items: [], count: 0 };
      },
    }),
  });
  try {
    const examples = await codeExamples();
    const pending = test.executeCode(`const currentRevision = 7;\n${examples[4]}`);
    await Promise.race([
      committed.promise,
      pending.then((result) => {
        throw new Error(JSON.stringify(result));
      }),
    ]);
    assert.deepEqual(seen, ["write"]);
    release.resolve();
    assert.deepEqual(await pending, {
      success: true,
      result: { revision: 8, validation: { ok: true, revision: 8 }, lint: { items: [], count: 0 } },
      logs: [],
    });
    assert.deepEqual(new Set(seen.slice(1)), new Set(["validate", "lint"]));
  } finally {
    release.resolve();
    await test.close();
  }
});

it("rejects a created deck id as an implicit target and does not mutate the unrelated bound deck", async () => {
  let mutations = 0;
  const test = await fixture({
    slides_deck_get_info: createTool({
      id: "slides_deck_get_info",
      description: "Read bound deck",
      inputSchema: nativeInput("deck_get_info"),
      execute: async () => ({ id: "source-deck", revision: 4 }),
    }),
    slides_deck_update_slide: createTool({
      id: "slides_deck_update_slide",
      description: "Write bound deck",
      inputSchema: nativeInput("deck_update_slide"),
      execute: async () => {
        mutations++;
        return { revision: 5 };
      },
    }),
  });
  try {
    const outcome = await test.executeCode(`
      const created = { id: "new-target" };
      const bound = await external_slides_deck_get_info({});
      if (bound.id !== created.id) return { limitation: "Target connection must be switched", bound: bound.id };
      await external_slides_deck_update_slide({slideId:"title",baseRevision:bound.revision,mutations:[]});
    `);
    assert.deepEqual(outcome, {
      success: true,
      result: { limitation: "Target connection must be switched", bound: "source-deck" },
      logs: [],
    });
    assert.equal(mutations, 0);
    assert.equal(nativeInput("deck_get_info").safeParse({ deckId: "new-target" }).success, false);
  } finally {
    await test.close();
  }
});

it("exposes the unsafe published counterexamples without inventing a scheduler", async () => {
  const { runInNewContext } = await import("node:vm");
  const examples = await codeExamples();
  const unsafe = examples[3]!;
  const releaseWrites = Promise.withResolvers<void>();
  const restoreStarted = Promise.withResolvers<void>();
  const releaseRestore = Promise.withResolvers<void>();
  const events: string[] = [];
  let restoreComplete = false;
  // Execute only the documented JavaScript scheduling example, not a local
  // implementation of native revision or approval policy.
  const pending = runInNewContext(`(async () => { ${unsafe} })()`, {
    writeSameDeckA: async () => {
      events.push("write-a");
      await releaseWrites.promise;
    },
    writeSameDeckB: async () => {
      events.push("write-b");
      await releaseWrites.promise;
    },
    restoreDeck: async () => {
      events.push("restore");
      restoreStarted.resolve();
      await releaseRestore.promise;
      restoreComplete = true;
    },
    validateDeck: async () => {
      events.push(restoreComplete ? "validate-final" : "validate-before-restore-completed");
    },
  });
  assert.deepEqual(events, ["write-a", "write-b"]);
  releaseWrites.resolve();
  await restoreStarted.promise;
  assert.ok(events.includes("validate-before-restore-completed"));
  releaseRestore.resolve();
  await pending;
});

for (const available of [true, false]) {
  it(`reads a ${available ? "compatible" : "missing"} template catalog through native Code Mode`, async () => {
    const catalog = nativeOutput("deck_list_templates").parse({
      templates: available
        ? [
            {
              id: "neutral-editorial",
              name: "Neutral editorial",
              category: "work",
              slides: 7,
              theme: "simple",
            },
          ]
        : [],
      default: "blank",
      manage: true,
    });
    const test = await fixture({
      slides_deck_list_templates: createTool({
        id: "slides_deck_list_templates",
        description: "Discover actual native templates",
        inputSchema: nativeInput("deck_list_templates"),
        outputSchema: nativeOutput("deck_list_templates"),
        execute: async () => catalog,
      }),
    });
    try {
      assert.deepEqual(
        await test.executeCode("return await external_slides_deck_list_templates({});"),
        {
          success: true,
          result: catalog,
          logs: [],
        },
      );
    } finally {
      await test.close();
    }
  });
}

it("joins the published known-slide reads before returning their results", async () => {
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const ids: string[] = [];
  const test = await fixture({
    slides_deck_get_slide: createTool({
      id: "slides_deck_get_slide",
      description: "Read known slides on a stable target",
      inputSchema: nativeInput("deck_get_slide"),
      execute: async (input) => {
        assert.ok(input && typeof input === "object" && "slideId" in input);
        ids.push(String(input.slideId));
        if (ids.length === 2) started.resolve();
        await release.promise;
        return { id: input.slideId };
      },
    }),
  });
  try {
    const examples = await codeExamples();
    const pending = test.executeCode(examples[1]!);
    await Promise.race([
      started.promise,
      pending.then((result) => {
        throw new Error(JSON.stringify(result));
      }),
    ]);
    assert.deepEqual(ids, ["problem", "architecture"]);
    release.resolve();
    assert.deepEqual(await pending, {
      success: true,
      result: [{ id: "problem" }, { id: "architecture" }],
      logs: [],
    });
  } finally {
    release.resolve();
    await test.close();
  }
});
