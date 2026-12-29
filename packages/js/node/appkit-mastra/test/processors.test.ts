import assert from "node:assert/strict";
import { describe, it, mock } from "node:test";

import { createDatabricksLanguageModel } from "@dbx-tools/model-protocol";
import { AGENT_STATUS_PART_TYPE, type AgentStatusPartData } from "@dbx-tools/shared-mastra";
import { MessageList } from "@mastra/core/agent";
import type { ProcessInputStepResult } from "@mastra/core/processors";
import { RequestContext } from "@mastra/core/request-context";
import { Workspace } from "@mastra/core/workspace";
import { generateText } from "ai";

import {
  SKILL_DISCOVERY_PROGRESS_DELAY_MS,
  skillDiscoveryProgressProcessor,
} from "../src/_skill-progress.ts";
import {
  buildResponsesProviderOptionsProcessor,
  sanitizeResponsesReasoningReplay,
  stripForeignResponsesState,
  stripStaleChartsProcessor,
} from "../src/processors.ts";
import { MASTRA_AI_DECIDE_REASONING_EFFORT_KEY } from "../src/serving.ts";

describe("blocking skill discovery progress", () => {
  function setup() {
    let release!: () => void;
    let fail!: (error: Error) => void;
    let calls = 0;
    const loaded = new Promise<void>((resolve, reject) => {
      release = resolve;
      fail = reject;
    });
    const workspace = new Workspace({
      skills: async () => {
        calls++;
        await loaded;
        return [];
      },
    });
    const updates: { type: string; data: AgentStatusPartData }[] = [];
    const controller = new AbortController();
    const args = {
      stepNumber: 0,
      requestContext: new RequestContext(),
      abortSignal: controller.signal,
      writer: {
        custom: (part: (typeof updates)[number]) => {
          updates.push(part);
        },
      },
    };
    const processor = skillDiscoveryProgressProcessor(workspace);
    return { workspace, release, fail, updates, controller, args, processor, calls: () => calls };
  }

  it("reports a blocking wait and completion with one stable identity", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const test = setup();
    try {
      const pending = test.processor.processInputStep!(test.args as never);
      assert.equal(test.updates.length, 0);
      mock.timers.tick(SKILL_DISCOVERY_PROGRESS_DELAY_MS);
      await Promise.resolve();
      assert.equal(test.updates[0]?.type, AGENT_STATUS_PART_TYPE);
      assert.equal(test.updates[0]?.data.status, "running");
      test.release();
      await pending;
      assert.deepEqual(
        test.updates.map((part) => part.data.status),
        ["running", "complete"],
      );
      assert.equal(test.updates[0]?.data.id, test.updates[1]?.data.id);
      await test.workspace.skills!.getScoped!({ requestContext: test.args.requestContext });
      assert.equal(test.calls(), 1);
    } finally {
      test.release();
      mock.timers.reset();
    }
  });

  it("keeps fast loads and subsequent native background refresh silent", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const test = setup();
    try {
      test.release();
      await test.processor.processInputStep!(test.args as never);
      const scoped = await test.workspace.skills!.getScoped!({
        requestContext: test.args.requestContext,
      });
      await scoped.maybeRefresh?.({ requestContext: test.args.requestContext });
      mock.timers.tick(SKILL_DISCOVERY_PROGRESS_DELAY_MS * 10);
      assert.deepEqual(test.updates, []);
    } finally {
      test.release();
      mock.timers.reset();
    }
  });

  it("skips later model steps, non-streaming runs, and already-aborted turns", async () => {
    const test = setup();
    await test.processor.processInputStep!({ ...test.args, stepNumber: 1 } as never);
    await test.processor.processInputStep!({ ...test.args, writer: undefined } as never);
    test.controller.abort();
    await test.processor.processInputStep!(test.args as never);
    assert.equal(test.calls(), 0);
    assert.deepEqual(test.updates, []);
  });

  it("ends visible discovery on cancellation without later success updates", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const test = setup();
    try {
      const pending = test.processor.processInputStep!(test.args as never);
      mock.timers.tick(SKILL_DISCOVERY_PROGRESS_DELAY_MS);
      await Promise.resolve();
      test.controller.abort();
      test.release();
      await pending;
      assert.deepEqual(
        test.updates.map((part) => part.data.status),
        ["running", "cancelled"],
      );
    } finally {
      test.release();
      mock.timers.reset();
    }
  });

  it("shows discovery failures and preserves the native failure", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const test = setup();
    try {
      const pending = test.processor.processInputStep!(test.args as never);
      mock.timers.tick(SKILL_DISCOVERY_PROGRESS_DELAY_MS);
      await Promise.resolve();
      test.fail(new Error("Workspace unavailable"));
      await assert.rejects(Promise.resolve(pending), /Workspace unavailable/);
      assert.deepEqual(
        test.updates.map((part) => part.data.status),
        ["running", "error"],
      );
      assert.equal(test.updates[1]?.data.detail, "Workspace unavailable");
    } finally {
      test.release();
      mock.timers.reset();
    }
  });

  it("does not fail discovery when the progress writer disconnects", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    const test = setup();
    try {
      const pending = test.processor.processInputStep!({
        ...test.args,
        writer: {
          custom: () => {
            throw new Error("Disconnected");
          },
        },
      } as never);
      mock.timers.tick(SKILL_DISCOVERY_PROGRESS_DELAY_MS);
      await Promise.resolve();
      test.release();
      await pending;
    } finally {
      test.release();
      mock.timers.reset();
    }
  });
});

describe("Responses provider options", () => {
  it("requests visible reasoning by default for every Responses provider namespace", () => {
    const processor = buildResponsesProviderOptionsProcessor(true);
    const result = processor.processInputStep!({
      model: { provider: "databricks.responses", modelId: "model-a" },
      providerOptions: { databricks: { reasoningEffort: "high" } },
    } as never);

    assert.deepEqual(result, {
      providerOptions: {
        databricks: {
          store: false,
          reasoningSummary: "auto",
          reasoningEffort: "high",
        },
      },
    });
  });

  it("preserves an explicit summary setting and enforces stateless replay", () => {
    const processor = buildResponsesProviderOptionsProcessor(true);
    const result = processor.processInputStep!({
      model: { provider: "openai.responses", modelId: "model-a" },
      providerOptions: { openai: { store: true, reasoningSummary: "detailed" } },
    } as never);

    assert.deepEqual(result, {
      providerOptions: {
        openai: {
          store: false,
          reasoningSummary: "detailed",
        },
      },
    });
  });

  it("omits summary output when reasoning emission is disabled", () => {
    const processor = buildResponsesProviderOptionsProcessor(false);
    const result = processor.processInputStep!({
      model: { provider: "openai.responses", modelId: "model-a" },
      providerOptions: { openai: { reasoningSummary: "detailed", reasoningEffort: "low" } },
    } as never);

    assert.deepEqual(result, {
      providerOptions: {
        openai: {
          store: false,
          reasoningEffort: "low",
        },
      },
    });
  });

  it("leaves non-Responses protocols on their native reasoning behavior", () => {
    const processor = buildResponsesProviderOptionsProcessor(true);
    assert.equal(
      processor.processInputStep!({
        model: { provider: "openai.chat", modelId: "model-a" },
      } as never),
      undefined,
    );
  });

  it("applies the AI Decide effort to Responses and Chat provider options", () => {
    const processor = buildResponsesProviderOptionsProcessor(true);
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_AI_DECIDE_REASONING_EFFORT_KEY, "high");

    assert.deepEqual(
      processor.processInputStep!({
        model: { provider: "databricks.responses", modelId: "model-a" },
        providerOptions: { databricks: { reasoningEffort: "low" } },
        requestContext,
      } as never),
      {
        providerOptions: {
          databricks: {
            store: false,
            reasoningSummary: "auto",
            reasoningEffort: "high",
          },
        },
      },
    );
    assert.deepEqual(
      processor.processInputStep!({
        model: { provider: "databricks.chat", modelId: "model-b" },
        requestContext,
      } as never),
      {
        providerOptions: {
          databricks: {
            reasoningEffort: "high",
          },
        },
      },
    );
  });

  it("maps the AI Decide effort to the native Anthropic effort option", () => {
    const processor = buildResponsesProviderOptionsProcessor(true);
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_AI_DECIDE_REASONING_EFFORT_KEY, "xhigh");

    assert.deepEqual(
      processor.processInputStep!({
        model: { provider: "databricks", modelId: "claude-model" },
        requestContext,
      } as never),
      {
        providerOptions: {
          databricks: {
            effort: "xhigh",
          },
        },
      },
    );
  });

  it("serializes the default summary into the Responses request", async () => {
    let received: Request | undefined;
    const model = createDatabricksLanguageModel({
      modelId: "model-a",
      protocol: "responses",
      providerName: "databricks",
      host: "https://example.cloud.databricks.com",
      headers: { authorization: "Bearer test" },
      fetch: new Proxy(globalThis.fetch, {
        async apply(_target, _thisArg, [input, init]: Parameters<typeof globalThis.fetch>) {
          received =
            input instanceof Request ? new Request(input, init) : new Request(String(input), init);
          return Response.json(
            { error: { message: "stop after request capture" } },
            { status: 400 },
          );
        },
      }),
    });
    const requestContext = new RequestContext();
    requestContext.set(MASTRA_AI_DECIDE_REASONING_EFFORT_KEY, "high");
    const result = buildResponsesProviderOptionsProcessor(true).processInputStep!({
      model,
      requestContext,
    } as never) as ProcessInputStepResult;

    assert.ok(result.providerOptions);
    await assert.rejects(
      generateText({
        model,
        prompt: "Explain the result.",
        providerOptions: result.providerOptions,
      }),
    );
    assert.ok(received);
    const body = JSON.parse(await received.clone().text()) as Record<string, unknown>;
    assert.deepEqual(body.reasoning, { effort: "high", summary: "auto" });
  });
});

describe("Responses model history compatibility", () => {
  it("drops partial streamed reasoning that has no replay metadata", () => {
    const prompt = [
      {
        role: "assistant",
        content: [
          {
            type: "reasoning",
            text: "An interrupted partial thought",
          },
          {
            type: "text",
            text: "A completed answer fragment",
          },
        ],
      },
    ];

    assert.deepEqual(
      sanitizeResponsesReasoningReplay.applyToPrompt!({
        prompt: prompt as never,
        model: { provider: "databricks.responses", modelId: "model-a" },
      }),
      [
        {
          role: "assistant",
          content: [
            {
              type: "text",
              text: "A completed answer fragment",
            },
          ],
        },
      ],
    );
  });

  it("replays completed summaries without raw reasoning content", () => {
    const prompt = [
      {
        role: "assistant",
        content: [
          {
            type: "reasoning",
            text: "A completed summary",
            providerOptions: {
              openai: {
                itemId: "rs-a",
                reasoningSummary: [{ type: "summary_text", text: "A completed summary" }],
                reasoningContent: [{ type: "reasoning_text", text: "Private chain" }],
                reasoningEncryptedContent: "encrypted-a",
              },
            },
          },
        ],
      },
    ];

    assert.deepEqual(
      sanitizeResponsesReasoningReplay.applyToPrompt!({
        prompt: prompt as never,
        model: { provider: "openai.responses", modelId: "model-a" },
      }),
      [
        {
          role: "assistant",
          content: [
            {
              type: "reasoning",
              text: "A completed summary",
              providerOptions: {
                openai: {
                  itemId: "rs-a",
                  reasoningSummary: [{ type: "summary_text", text: "A completed summary" }],
                  reasoningContent: null,
                  reasoningEncryptedContent: "encrypted-a",
                },
              },
            },
          ],
        },
      ],
    );
  });

  it("leaves non-Responses reasoning unchanged", () => {
    const prompt = [
      {
        role: "assistant",
        content: [{ type: "reasoning", text: "Native chat reasoning" }],
      },
    ];

    assert.equal(
      sanitizeResponsesReasoningReplay.applyToPrompt!({
        prompt: prompt as never,
        model: { provider: "openai.chat", modelId: "model-a" },
      }),
      undefined,
    );
  });

  it("removes only model-bound state from a different concrete model", () => {
    const messageList = new MessageList()
      .add(
        {
          id: "assistant-a",
          role: "assistant",
          metadata: { modelId: "model-a" },
          parts: [
            {
              type: "reasoning",
              text: "Model A reasoning",
              providerMetadata: {
                openai: { itemId: "rs-a", reasoningEncryptedContent: "encrypted-a" },
              },
            },
            {
              type: "text",
              text: "Answer from A",
              providerMetadata: { openai: { itemId: "msg-a" } },
            },
          ],
        },
        "memory",
      )
      .add(
        {
          id: "assistant-b",
          role: "assistant",
          metadata: { modelId: "model-b" },
          parts: [
            {
              type: "reasoning",
              text: "Model B reasoning",
              providerMetadata: {
                openai: { itemId: "rs-b", reasoningEncryptedContent: "encrypted-b" },
              },
            },
          ],
        },
        "memory",
      );
    const prompt = [
      {
        role: "assistant",
        content: [
          {
            type: "reasoning",
            text: "Model A reasoning",
            providerOptions: {
              openai: { itemId: "rs-a", reasoningEncryptedContent: "encrypted-a" },
            },
          },
          {
            type: "text",
            text: "Answer from A",
            providerOptions: { openai: { itemId: "msg-a", stable: "keep" } },
          },
          {
            type: "tool-call",
            toolCallId: "call-a",
            toolName: "lookup",
            input: {},
            providerOptions: { openai: { itemId: "fc-a", resultItemId: "msg-a" } },
          },
        ],
      },
      {
        role: "assistant",
        content: [
          {
            type: "reasoning",
            text: "Model B reasoning",
            providerOptions: {
              openai: { itemId: "rs-b", reasoningEncryptedContent: "encrypted-b" },
            },
          },
        ],
      },
    ];

    const result = stripForeignResponsesState.applyToPrompt!({
      prompt: prompt as never,
      model: { provider: "openai.responses", modelId: "model-b" },
      messageList,
    });

    assert.deepEqual(result, [
      {
        role: "assistant",
        content: [
          {
            type: "text",
            text: "Answer from A",
            providerOptions: { openai: { stable: "keep" } },
          },
          {
            type: "tool-call",
            toolCallId: "call-a",
            toolName: "lookup",
            input: {},
            providerOptions: { openai: { itemId: "fc-a" } },
          },
        ],
      },
      prompt[1],
    ]);
  });

  it("retains compatible state when Smart Router selects the same model", () => {
    const messageList = new MessageList().add(
      {
        id: "assistant-a",
        role: "assistant",
        metadata: { modelId: "model-a" },
        parts: [
          {
            type: "reasoning",
            text: "Reasoning",
            providerMetadata: {
              openai: { itemId: "rs-a", reasoningEncryptedContent: "encrypted-a" },
            },
          },
        ],
      },
      "memory",
    );
    const prompt = [
      {
        role: "assistant",
        content: [
          {
            type: "reasoning",
            text: "Reasoning",
            providerOptions: {
              openai: { itemId: "rs-a", reasoningEncryptedContent: "encrypted-a" },
            },
          },
        ],
      },
    ];

    assert.equal(
      stripForeignResponsesState.applyToPrompt!({
        prompt: prompt as never,
        model: { provider: "openai.responses", modelId: "model-a" },
        messageList,
      }),
      undefined,
    );
  });
});

describe("stale chart ids", () => {
  it("drops nested ids from replayed results and leaves other results untouched", () => {
    const untouched = { rows: [{ store: 7, total: undefined }] };
    const parts = [
      { chartId: "old", datasets: [{ chartId: "nested", title: "Sales" }] },
      untouched,
    ].map((result) => ({ type: "tool-invocation", toolInvocation: { result } }));

    stripStaleChartsProcessor.processInput!({
      messages: [{ role: "assistant", content: { parts } }],
    } as never);

    assert.deepEqual(parts[0]!.toolInvocation.result, { datasets: [{ title: "Sales" }] });
    assert.equal(parts[1]!.toolInvocation.result, untouched);
  });
});
