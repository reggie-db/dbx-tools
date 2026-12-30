import assert from "node:assert/strict";
import { after, afterEach, before, describe, it, mock } from "node:test";
import { ServiceContext, type WorkspaceClient } from "@databricks/appkit";
import { MASTRA_USER_KEY } from "@dbx-tools/appkit";
import { countModelTokens } from "@dbx-tools/appkit-model-gateway";
import { log } from "@dbx-tools/shared-core";
import { AGENT_STATUS_PART_TYPE, type AgentStatusPartData } from "@dbx-tools/shared-mastra";
import { MessageList, type AgentExecutionOptions } from "@mastra/core/agent";
import { isDurableAgent } from "@mastra/core/agent/durable";
import { Mastra } from "@mastra/core/mastra";
import { RequestContext } from "@mastra/core/request-context";
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";

// Exercise the published package and native registration, not just helper output.
import { buildAgents } from "../index.ts";
import {
  ProgressRequestSchema,
  stepBudgetOptions,
  type ProgressRequest,
} from "../src/_step-budget.ts";
import { closeModelCatalogs, serviceModelWorkspaceClient } from "../src/model.ts";

type NativeStopWhen = Exclude<NonNullable<AgentExecutionOptions["stopWhen"]>, readonly unknown[]>;
type StopWhen = (context: Parameters<NativeStopWhen>[0]) => ReturnType<NativeStopWhen>;
type Step = Parameters<StopWhen>[0]["steps"][number];
type BudgetOptions = Awaited<ReturnType<typeof stepBudgetOptions>>;

let previousCatalogPath: string | undefined;
before(() => {
  previousCatalogPath = process.env.DBX_MODEL_CATALOG_PATH;
  process.env.DBX_MODEL_CATALOG_PATH = new URL(
    "../../model/test/fixtures/model-catalog/catalog.json",
    import.meta.url,
  ).pathname;
});
after(async () => {
  await closeModelCatalogs();
  if (previousCatalogPath === undefined) delete process.env.DBX_MODEL_CATALOG_PATH;
  else process.env.DBX_MODEL_CATALOG_PATH = previousCatalogPath;
});
afterEach(() => mock.restoreAll());

function serviceClient(): WorkspaceClient {
  const client = {
    authenticate: async (headers: Headers) => {
      headers.set("authorization", "Bearer app-sp");
    },
    servingEndpoints: {
      async *list() {
        for (const name of ["databricks-gpt-5-4", "databricks-gpt-5-4-mini"]) {
          yield {
            name,
            task: "llm/v1/chat",
            config: { served_entities: [{ foundation_model: { name: `system.ai.${name}` } }] },
          };
        }
      },
    },
  } as unknown as WorkspaceClient;
  const host = new URL(`https://${crypto.randomUUID()}.example.com`);
  client.getHost = async () => host.href;
  mock.method(ServiceContext, "isInitialized", () => true);
  mock.method(ServiceContext, "get", () => ({
    client,
    serviceUserId: "app-sp",
    workspaceId: Promise.resolve("workspace"),
  }));
  return client;
}

function decide(handler: (request: Request) => Response | Promise<Response>): void {
  mock.method(
    globalThis,
    "fetch",
    async (...[input, init]: Parameters<typeof globalThis.fetch>) => {
      const request =
        input instanceof Request ? new Request(input, init) : new Request(String(input), init);
      assert.match(request.url, /\/api\/2\.0\/ai-functions\/ai-decide$/);
      assert.equal(request.headers.get("authorization"), "Bearer app-sp");
      return handler(request);
    },
  );
}

function answer(choice: string): Response {
  return Response.json({
    response: { answers: { progress: { type: "choice", choice } } },
    metadata: { version: "2.0" },
    error_message: null,
  });
}

function progressState(request: ProgressRequest): ProgressRequest["state"][0]["data"] {
  return request.state[0].data;
}

async function prepare(
  options: BudgetOptions,
  text = "Finish the requested analysis.",
  signal?: AbortSignal,
  updates?: AgentStatusPartData[],
) {
  const messageList = new MessageList();
  messageList.add({ role: "user", content: text }, "input");
  await options.prepareStep?.({
    messageList,
    messages: messageList.get.input.db(),
    tools: {},
    systemMessages: [],
    state: {},
    steps: [],
    stepNumber: 0,
    retryCount: 0,
    model: new MastraLanguageModelV2Mock({}),
    abortSignal: signal,
    ...(updates
      ? {
          writer: {
            custom: async (part) => {
              assert.equal(part.type, AGENT_STATUS_PART_TYPE);
              assert.ok("data" in part);
              updates.push(part.data as AgentStatusPartData);
            },
          },
        }
      : {}),
    abort: () => {
      throw new Error("Unexpected abort");
    },
  });
}

function steps(count: number): Step[] {
  return Array.from(
    { length: count },
    (_, index) =>
      ({
        finishReason: "tool-calls",
        text: `Verified result ${index + 1}.`,
        toolResults: [{ toolName: "inspect", result: { message: `Found ${index + 1} records.` } }],
      }) as unknown as Step,
  );
}

function stopped(options: BudgetOptions, count: number | Step[]) {
  assert.equal(typeof options.stopWhen, "function");
  return (options.stopWhen as StopWhen)({
    steps: typeof count === "number" ? steps(count) : count,
  } as Parameters<StopWhen>[0]);
}

describe("agent progress checkpoints", () => {
  it("keeps an explicit hard limit without probing when disabled", async () => {
    mock.method(ServiceContext, "isInitialized", () => {
      throw new Error("Must not resolve auth");
    });
    assert.deepEqual(await stepBudgetOptions({ agentMaxStepsCheck: false }, 7), { maxSteps: 7 });
  });

  it("retains the hard limit when the automatic probe fails", async () => {
    serviceClient();
    decide(() => new Response("denied", { status: 403 }));
    const options = await stepBudgetOptions({}, 7);
    assert.deepEqual(options, { maxSteps: 7 });
  });

  it("reuses the stable service-principal availability cache across turns", async () => {
    serviceClient();
    let probes = 0;
    decide(async (request) => {
      probes += 1;
      const body: unknown = await request.json();
      assert.ok(body && typeof body === "object" && "questions" in body);
      return Response.json({
        response: {
          answers: { selection: { type: "choice", choice: "choice_1" } },
        },
        metadata: { version: "2.0" },
        error_message: null,
      });
    });
    const first = await stepBudgetOptions({}, 7);
    const second = await stepBudgetOptions({}, 7);
    assert.equal(first.maxSteps, undefined);
    assert.equal(typeof first.stopWhen, "function");
    assert.equal(typeof second.stopWhen, "function");
    assert.equal(probes, 1, "One probe uses one shared AI Decide request");
  });

  it("uses the configured model workspace for the probe and progress checks", async () => {
    const configured = serviceClient();
    mock.method(ServiceContext, "isInitialized", () => {
      throw new Error("Must not resolve the service principal");
    });
    const host = await configured.getHost();
    let probes = 0;
    let checks = 0;
    decide(async (request) => {
      assert.ok(request.url.startsWith(String(host)));
      const body: unknown = await request.json();
      if (ProgressRequestSchema.safeParse(body).success) {
        checks += 1;
        return answer("stop");
      }
      probes += 1;
      return Response.json({
        response: { answers: { selection: { type: "choice", choice: "choice_1" } } },
        metadata: { version: "2.0" },
        error_message: null,
      });
    });
    const options = await stepBudgetOptions({ modelWorkspaceClient: configured }, 1);
    await prepare(options);
    assert.equal(await stopped(options, 1), true);
    assert.deepEqual({ probes, checks }, { probes: 1, checks: 1 });
  });

  it("rejects invalid budgets instead of creating an unbounded run", async () => {
    for (const value of [0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      await assert.rejects(stepBudgetOptions({ agentMaxStepsCheck: false }, value));
    }
    await assert.rejects(stepBudgetOptions({ agentMaxStepsCheckInterval: 0 }, 5));
  });

  it("checks at the threshold, every five extra steps, and latches a stop", async () => {
    serviceClient();
    let clock = 100;
    mock.method(performance, "now", () => clock);
    const requests: ProgressRequest[] = [];
    decide(async (request) => {
      requests.push(ProgressRequestSchema.parse(await request.json()));
      return answer(requests.length === 3 ? "stop" : "continue");
    });
    const options = await stepBudgetOptions({ agentMaxStepsCheck: true }, 3);
    assert.equal("maxSteps" in options, false);
    await prepare(options);
    assert.equal(await stopped(options, 2), false);
    clock = 1_600;
    assert.equal(await stopped(options, 3), false);
    assert.equal(await stopped(options, 3), false);
    assert.equal(await stopped(options, 7), false);
    assert.equal(await stopped(options, 8), false);
    assert.equal(await stopped(options, 12), false);
    assert.equal(await stopped(options, 13), true);
    assert.equal(await stopped(options, 14), true);
    assert.deepEqual(
      requests.map((request) => progressState(request).total_steps),
      [3, 8, 13],
    );
    assert.equal(
      requests[0] ? progressState(requests[0]).original_request : undefined,
      "Finish the requested analysis.",
    );
    assert.equal(requests[0] ? progressState(requests[0]).total_elapsed_ms : undefined, 1_500);
    assert.match(progressState(requests[0]!).recent_history, /inspect: Found 3 records/);
  });

  it("appends configured long-running-tool context without replacing the core policy", async () => {
    serviceClient();
    const requests: ProgressRequest[] = [];
    decide(async (request) => {
      requests.push(ProgressRequestSchema.parse(await request.json()));
      return answer(requests.length === 1 ? "continue" : "stop");
    });
    const context =
      "export_report polls a warehouse job and may need 20 steps; repeated status polls with changing job progress are expected.";
    const options = await stepBudgetOptions(
      { agentMaxStepsCheck: true, agentMaxStepsCheckInstructions: `  ${context}\n` },
      1,
    );
    const baseline = await stepBudgetOptions({ agentMaxStepsCheck: true }, 1);
    await prepare(options);
    await prepare(baseline);
    assert.equal(await stopped(options, 1), false);
    assert.equal(await stopped(baseline, 1), true);
    const [custom, plain] = requests.map((request) => request.questions.progress);
    assert.ok(custom && plain);
    assert.ok(custom.instructions.startsWith(plain.instructions), "Core policy stays first");
    assert.ok(custom.instructions.endsWith(context), "Context is appended, trimmed");
    assert.match(custom.instructions, /does not override the rules above/);
    assert.deepEqual(custom.criteria, plain.criteria);
    assert.doesNotMatch(plain.instructions, /Deployment context/);
    // The custom context informs but never forces the decision.
    assert.equal(await stopped(options, 6), true);
    assert.equal(requests.length, 3);
  });

  it("treats empty instructions as the default policy and rejects oversized context", async () => {
    serviceClient();
    const requests: ProgressRequest[] = [];
    decide(async (request) => {
      requests.push(ProgressRequestSchema.parse(await request.json()));
      return answer("continue");
    });
    for (const value of [undefined, "", "   \n"]) {
      const options = await stepBudgetOptions(
        { agentMaxStepsCheck: true, agentMaxStepsCheckInstructions: value },
        1,
      );
      await prepare(options);
      await stopped(options, 1);
    }
    const unique = new Set(requests.map((request) => request.questions.progress.instructions));
    assert.equal(unique.size, 1);
    assert.doesNotMatch([...unique][0] ?? "", /Deployment context/);
    await assert.rejects(
      stepBudgetOptions(
        { agentMaxStepsCheck: true, agentMaxStepsCheckInstructions: "x".repeat(4_001) },
        1,
      ),
    );
    assert.deepEqual(
      await stepBudgetOptions(
        { agentMaxStepsCheck: false, agentMaxStepsCheckInstructions: "Long tools are fine." },
        7,
      ),
      { maxSteps: 7 },
    );
  });

  it("emits one lifecycle status per decision with stable run-scoped identity", async () => {
    serviceClient();
    decide(() => answer("continue"));
    const updates: AgentStatusPartData[] = [];
    const options = await stepBudgetOptions({ agentMaxStepsCheck: true }, 1);
    await prepare(options, "Finish the analysis.", undefined, updates);
    assert.equal(await stopped(options, 1), false);
    assert.deepEqual(
      updates.map(({ status }) => status),
      ["running", "complete"],
    );
    assert.equal(updates[0]?.id, updates[1]?.id);
    assert.match(updates[0]?.label ?? "", /progress/i);
  });

  it("does not count processor retries or share budgets between concurrent turns", async () => {
    serviceClient();
    const requests: ProgressRequest[] = [];
    decide(async (request) => {
      requests.push(ProgressRequestSchema.parse(await request.json()));
      return answer("continue");
    });
    const config = { agentMaxStepsCheck: true, agentMaxStepsCheckInterval: 2 } as const;
    const first = await stepBudgetOptions(config, 2);
    const second = await stepBudgetOptions(config, 2);
    await prepare(first, "First request.");
    await prepare(second, "Second request.");
    const retry = { ...steps(1)[0], finishReason: "retry" } as unknown as Step;
    assert.equal(await stopped(first, [...steps(1), retry]), false);
    await Promise.all([stopped(first, 2), stopped(first, 2), stopped(second, 2)]);
    assert.deepEqual(requests.map((request) => progressState(request).original_request).sort(), [
      "First request.",
      "Second request.",
    ]);
    await stopped(first, 4);
    assert.deepEqual(
      requests.map((request) => progressState(request).total_steps),
      [2, 2, 4],
    );
  });

  it("keeps using the captured app client after request context is gone", async () => {
    serviceClient();
    decide(() => answer("continue"));
    const options = await stepBudgetOptions({ agentMaxStepsCheck: true }, 1);
    await prepare(options);
    mock.method(ServiceContext, "get", () => {
      throw new Error("No client context remains");
    });
    assert.equal(await stopped(options, 1), false);
  });

  it("bounds request/history tokens and omits reasoning, tool arguments, and images", async () => {
    serviceClient();
    let captured: ProgressRequest | undefined;
    decide(async (request) => {
      captured = ProgressRequestSchema.parse(await request.json());
      return answer("stop");
    });
    const options = await stepBudgetOptions({ agentMaxStepsCheck: true }, 1);
    await prepare(options, "request ".repeat(3_000));
    const history = steps(15).map(
      (step) =>
        ({
          ...step,
          text: "progress ".repeat(800),
          reasoning: "private-reasoning",
          toolCalls: [{ toolName: "inspect", args: { secret: "private-arguments" } }],
          toolResults: [
            {
              toolName: "inspect",
              result: {
                messages: [
                  {
                    role: "assistant",
                    content: [
                      { type: "text", text: "Verified useful result. ".repeat(400) },
                      { type: "image", image: "private-image" },
                      { type: "reasoning", text: "private-reasoning" },
                    ],
                  },
                ],
              },
            },
          ],
        }) as unknown as Step,
    );
    assert.equal(await stopped(options, history), true);
    assert.ok(captured);
    assert.ok(countModelTokens(progressState(captured).original_request) <= 1_024);
    assert.ok(countModelTokens(progressState(captured).recent_history) <= 3_072);
    assert.doesNotMatch(JSON.stringify(captured), /private-(reasoning|arguments|image)/);
  });

  it("fails closed on invalid decisions and service errors", async () => {
    serviceClient();
    for (const response of [
      answer("maybe"),
      Response.json({}),
      new Response("unavailable", { status: 503 }),
    ]) {
      decide(() => response);
      const options = await stepBudgetOptions({ agentMaxStepsCheck: true }, 1);
      await prepare(options);
      assert.equal(await stopped(options, 1), true);
      assert.equal(await stopped(options, 2), true);
    }
  });

  it("cancels an in-flight decision through the native step abort signal", async () => {
    serviceClient();
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    decide(
      (request) =>
        new Promise((_resolve, reject) => {
          request.signal.addEventListener("abort", () => reject(request.signal.reason), {
            once: true,
          });
          entered();
        }),
    );
    const abort = new AbortController();
    const options = await stepBudgetOptions({ agentMaxStepsCheck: true }, 1);
    await prepare(options, "Finish the analysis.", abort.signal);
    const decision = stopped(options, 1);
    await started;
    abort.abort();
    assert.equal(await decision, true);
  });

  it("stops when the decision request timeout expires", async () => {
    serviceClient();
    const timeout = new AbortController();
    mock.method(AbortSignal, "timeout", () => timeout.signal);
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    decide(
      (request) =>
        new Promise((_resolve, reject) => {
          request.signal.addEventListener("abort", () => reject(request.signal.reason), {
            once: true,
          });
          entered();
        }),
    );
    const options = await stepBudgetOptions({ agentMaxStepsCheck: true }, 1);
    await prepare(options);
    const decision = stopped(options, 1);
    await started;
    timeout.abort(new DOMException("Decision timed out", "TimeoutError"));
    assert.equal(await decision, true);
  });
});

describe("native Mastra continuation", () => {
  for (const backgroundTurns of [false, true]) {
    for (const scenario of [
      { name: "progress checks", enabled: true, expectedSteps: 4, checks: [2, 4] },
      { name: "disabled checks", enabled: false, expectedSteps: 2, checks: [] },
      { name: "explicit per-call cap", enabled: true, callLimit: 3, expectedSteps: 3, checks: [2] },
      { name: "normal final answer", enabled: true, finalAt: 2, expectedSteps: 2, checks: [] },
      {
        name: "a definition's own step budget as its first check",
        enabled: true,
        definitionLimit: 2,
        expectedSteps: 4,
        checks: [2, 4],
      },
    ]) {
      it(`${backgroundTurns ? "durable" : "plain"} agent honors ${scenario.name}`, async () => {
        const sp = serviceClient();
        assert.equal(serviceModelWorkspaceClient(), sp);
        const requests: ProgressRequest[] = [];
        decide(async (request) => {
          requests.push(ProgressRequestSchema.parse(await request.json()));
          return answer(requests.length === 1 ? "continue" : "stop");
        });
        let modelSteps = 0;
        const model = new MastraLanguageModelV2Mock({
          doStream: async () => {
            modelSteps += 1;
            assert.ok(modelSteps <= 5, "Native loop must respect the stop decision");
            const final = modelSteps === scenario.finalAt;
            return {
              stream: new ReadableStream({
                start(controller) {
                  controller.enqueue({ type: "stream-start", warnings: [] });
                  if (final) {
                    controller.enqueue({ type: "text-start", id: "answer" });
                    controller.enqueue({
                      type: "text-delta",
                      id: "answer",
                      delta: "Inspection complete.",
                    });
                    controller.enqueue({ type: "text-end", id: "answer" });
                  } else {
                    controller.enqueue({
                      type: "tool-call",
                      toolCallId: `call-${modelSteps}`,
                      toolName: "inspect",
                      input: "{}",
                    });
                  }
                  controller.enqueue({
                    type: "finish",
                    finishReason: final ? "stop" : "tool-calls",
                    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
                  });
                  controller.close();
                },
              }),
            };
          },
        });
        const built = await buildAgents({
          config: {
            agentMaxSteps: scenario.definitionLimit ? 20 : 2,
            agentMaxStepsCheck: scenario.enabled,
            agentMaxStepsCheckInterval: 2,
            agents: {
              analyst: {
                model,
                backgroundTurns,
                ambientTools: false,
                codeMode: false,
                workspace: () => undefined,
                instructions: "Inspect until done.",
                ...(scenario.definitionLimit
                  ? { defaultOptions: { maxSteps: scenario.definitionLimit } }
                  : {}),
                tools: {
                  inspect: createTool({
                    id: "inspect",
                    description: "Inspect progress.",
                    inputSchema: z.object({}),
                    execute: async () => ({ message: "Verified another result." }),
                  }),
                },
              },
            },
          },
          context: undefined,
          log: log.logger("test/step-budget"),
        });
        const mastra = new Mastra({ agents: built.agents, logger: false });
        const agent = mastra.getAgent("analyst");
        const requestContext = new RequestContext();
        requestContext.set(MASTRA_USER_KEY, {
          id: "caller",
          executionContext: {
            client: {
              authenticate: () => {
                throw new Error("Must not use OBO for decisions");
              },
            },
          },
        });
        const result = await agent.stream("Complete the inspection.", {
          requestContext,
          ...(scenario.callLimit ? { maxSteps: scenario.callLimit } : {}),
        });
        const streamed: unknown[] = [];
        for await (const chunk of result.fullStream) {
          assert.notEqual(chunk.type, "error", JSON.stringify(chunk));
          if (String(chunk.type) === AGENT_STATUS_PART_TYPE) streamed.push(chunk);
        }
        assert.equal(modelSteps, scenario.expectedSteps);
        assert.deepEqual(
          requests.map((request) => progressState(request).total_steps),
          scenario.checks,
        );
        if (requests.length) {
          assert.equal(progressState(requests[0]!).original_request, "Complete the inspection.");
          assert.match(progressState(requests[0]!).recent_history, /Verified another result/);
          assert.ok(streamed.length > 0, "Progress status reaches the native stream");
          if (isDurableAgent(agent)) {
            const replay = await agent.observe(result.runId, { closeOnSuspend: true });
            const replayed: unknown[] = [];
            for await (const chunk of replay.output.fullStream) {
              if (String(chunk.type) === AGENT_STATUS_PART_TYPE) replayed.push(chunk);
            }
            replay.detach();
            assert.ok(replayed.length > 0, "Progress status remains in native durable replay");
          }
        }
      });
    }
  }

  it("lets a delegated run pass the calling model's step guess", async () => {
    serviceClient();
    let checks = 0;
    decide(async () => answer((checks += 1) === 1 ? "continue" : "stop"));
    let delegatedSteps = 0;
    let supervisorSteps = 0;
    const turn = (content: Record<string, unknown>, finishReason: "tool-calls" | "stop") => ({
      stream: new ReadableStream({
        start(controller) {
          controller.enqueue({ type: "stream-start", warnings: [] });
          if (finishReason === "stop") {
            controller.enqueue({ type: "text-start", id: "answer" });
            controller.enqueue({ type: "text-delta", id: "answer", delta: "Done." });
            controller.enqueue({ type: "text-end", id: "answer" });
          } else {
            controller.enqueue(content);
          }
          controller.enqueue({
            type: "finish",
            finishReason,
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          });
          controller.close();
        },
      }),
    });
    const definition = {
      backgroundTurns: false,
      ambientTools: false,
      codeMode: false,
      workspace: () => undefined,
    } as const;
    const built = await buildAgents({
      config: {
        agentMaxStepsCheck: true,
        agentMaxStepsCheckInterval: 2,
        agents: {
          analyst: {
            ...definition,
            instructions: "Inspect until done.",
            defaultOptions: { maxSteps: 4 },
            model: new MastraLanguageModelV2Mock({
              doStream: async () => {
                delegatedSteps += 1;
                assert.ok(delegatedSteps <= 7, "The delegated run must stop at its check");
                return turn(
                  {
                    type: "tool-call",
                    toolCallId: `inspect-${delegatedSteps}`,
                    toolName: "inspect",
                    input: "{}",
                  },
                  "tool-calls",
                );
              },
            }),
            tools: {
              inspect: createTool({
                id: "inspect",
                description: "Inspect progress.",
                inputSchema: z.object({}),
                execute: async () => ({ message: "Verified another result." }),
              }),
            },
          },
          lead: {
            ...definition,
            instructions: "Delegate the inspection.",
            agents: ["analyst"],
            model: new MastraLanguageModelV2Mock({
              doStream: async () => {
                supervisorSteps += 1;
                return turn(
                  {
                    type: "tool-call",
                    toolCallId: "delegate",
                    toolName: "agent-analyst",
                    input: JSON.stringify({ prompt: "Inspect.", maxSteps: 3 }),
                  },
                  supervisorSteps === 1 ? "tool-calls" : "stop",
                );
              },
            }),
          },
        },
      },
      context: undefined,
      log: log.logger("test/step-budget"),
    });
    const mastra = new Mastra({ agents: built.agents, logger: false });
    const result = await mastra.getAgent("lead").stream("Complete the inspection.", {
      requestContext: new RequestContext(),
    });
    for await (const chunk of result.fullStream) {
      assert.notEqual(chunk.type, "error", JSON.stringify(chunk));
    }

    // Checks at 4 and 6 steps end the run; neither the definition nor the guess of 3 caps it.
    assert.equal(delegatedSteps, 6);
  });
});
