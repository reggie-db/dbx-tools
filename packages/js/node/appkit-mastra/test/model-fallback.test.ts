import { afterEach, describe, expect, it } from "bun:test";
import type { WorkspaceClient } from "@databricks/appkit";
import { type CallerUser, MASTRA_AUTH_MODE_KEY, MASTRA_USER_KEY } from "@dbx-tools/appkit";
import { logger } from "@dbx-tools/shared-core";
import type { ModelWithRetries } from "@mastra/core/agent";
import { createScorer } from "@mastra/core/evals";
import { Mastra } from "@mastra/core/mastra";
import { MASTRA_RESOURCE_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { createTool } from "@mastra/core/tools";
import { z } from "zod";

import { type AnyMastraAgentDefinition, buildAgents } from "../src/agents.ts";
import { closeModelCatalogs } from "../src/model.ts";
import {
  MASTRA_AI_DECIDE_SESSION_KEY,
  MASTRA_MODEL_OVERRIDE_KEY,
  MASTRA_MODEL_ROUTE_KEY,
  MASTRA_MODEL_ROUTING_INPUT_KEY,
  type MastraModelRoute,
} from "../src/serving.ts";

const FIRST = "databricks-meta-llama-3-3-70b-instruct";
const SECOND = "databricks-llama-4-maverick";
const OTHER = "databricks-gpt-oss-120b";
const originalFetch = globalThis.fetch;

afterEach(async () => {
  globalThis.fetch = originalFetch;
  await closeModelCatalogs();
});

/** Serve a workspace where the `limited` endpoints reject every call with a 429. */
function workspace(
  limited: readonly string[],
  /** Tool call answering the first request, before the final reply. */
  toolCall?: { readonly name: string; readonly arguments: string },
) {
  let answered = 0;
  const host = `https://${crypto.randomUUID()}.cloud.databricks.com`;
  const served: string[] = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const call =
      input instanceof Request ? new Request(input, init) : new Request(String(input), init);
    if (!call.url.startsWith(host)) return originalFetch(input, init);
    if (call.method !== "POST" || !call.url.includes("/serving-endpoints")) {
      return Response.json({
        endpoints: [FIRST, SECOND, OTHER].map((name) => ({ name, task: "llm/v1/chat" })),
      });
    }
    const body = JSON.stringify(await call.json());
    const model = [FIRST, SECOND, OTHER].find(
      (name) => call.url.includes(name) || body.includes(name),
    )!;
    served.push(model);
    if (limited.includes(model)) {
      return Response.json({ message: "Rate limit exceeded" }, { status: 429 });
    }
    const frame = (delta: object, finish_reason: string | null) =>
      `data: ${JSON.stringify({ id: "c", object: "chat.completion.chunk", created: 0, model, choices: [{ index: 0, delta, finish_reason }] })}\n\n`;
    const call0 = answered++ === 0 ? toolCall : undefined;
    if (call0) {
      const tool_calls = [{ index: 0, id: "call-1", type: "function", function: call0 }];
      return new Response(
        `${frame({ role: "assistant", tool_calls }, null)}${frame({}, "tool_calls")}data: [DONE]\n\n`,
        { headers: { "content-type": "text/event-stream" } },
      );
    }
    return new Response(
      `${frame({ role: "assistant", content: "Done." }, null)}${frame({}, "stop")}data: [DONE]\n\n`,
      { headers: { "content-type": "text/event-stream" } },
    );
  }) as typeof fetch;
  const requestContext = new RequestContext();
  requestContext.set(MASTRA_USER_KEY, {
    id: "alice",
    executionContext: {
      client: {
        getHost: async () => host,
        authenticate: async (headers: Headers) => headers.set("authorization", "Bearer token"),
        modelServing: {},
      } as unknown as WorkspaceClient,
      principal: { type: "user", userId: "alice" },
      workspaceId: Promise.resolve("1"),
    },
  } satisfies CallerUser);
  requestContext.set(MASTRA_AUTH_MODE_KEY, "obo");
  requestContext.set(MASTRA_RESOURCE_ID_KEY, "alice");
  return { served, requestContext };
}

async function ask(
  definition: Partial<AnyMastraAgentDefinition>,
  requestContext: RequestContext,
  others: Record<string, AnyMastraAgentDefinition> = {},
) {
  const built = await buildAgents({
    config: {
      agentMaxStepsCheck: false,
      genieOne: false,
      workspaceSkills: false,
      agents: {
        assistant: {
          instructions: "Answer.",
          ambientTools: false,
          codeMode: false,
          workspace: () => undefined,
          // Leave waiting out of these tests: a failed call goes straight to the next model.
          errorProcessors: [
            { id: "stream-error-retry-processor", processAPIError: () => undefined },
          ],
          ...definition,
        },
        ...others,
      },
    },
    context: { getPlugins: () => new Map() },
    log: logger("test/model-fallback"),
  });
  const mastra = new Mastra({ agents: built.agents, storage: new InMemoryStore(), logger: false });
  const stream = await mastra.getAgent("assistant").stream("Hello", { requestContext });
  let text = "";
  for await (const chunk of stream.fullStream) {
    if (chunk.type === "text-delta") text += chunk.payload.text;
  }
  return { text, defaultModel: built.defaultModels.assistant };
}

const routeOf = (context: RequestContext) =>
  context.get(MASTRA_MODEL_ROUTE_KEY) as MastraModelRoute;

describe("model fallbacks", () => {
  for (const backgroundTurns of [false, true]) {
    it(`moves to the next model when one is rate limited (backgroundTurns: ${backgroundTurns})`, async () => {
      const { served, requestContext } = workspace([FIRST]);
      const { text, defaultModel } = await ask(
        { model: [FIRST, SECOND], backgroundTurns },
        requestContext,
      );
      expect(text).toBe("Done.");
      expect(new Set(served)).toEqual(new Set([FIRST, SECOND]));
      expect(served.at(-1)).toBe(SECOND);
      expect(routeOf(requestContext)).toMatchObject({
        model: SECOND,
        selection: "fallback",
        requestedModel: FIRST,
      });
      expect(defaultModel).toEqual({ kind: "configured", model: FIRST });
    });

    it(`stays on the first model while it works (backgroundTurns: ${backgroundTurns})`, async () => {
      const { served, requestContext } = workspace([]);
      await ask({ model: [FIRST, SECOND], backgroundTurns }, requestContext);
      expect(served).toEqual([FIRST]);
      expect(routeOf(requestContext).model).toBe(FIRST);
    });
  }

  for (const backgroundTurns of [false, true]) {
    it(`keeps later steps and turns off a limited model (backgroundTurns: ${backgroundTurns})`, async () => {
      const lookup = createTool({
        id: "lookup",
        description: "Look up.",
        inputSchema: z.object({}),
        execute: async () => "found",
      });
      const { served, requestContext } = workspace([FIRST], { name: "lookup", arguments: "{}" });
      const definition = { model: [FIRST, SECOND], backgroundTurns, tools: () => ({ lookup }) };
      expect((await ask(definition, requestContext)).text).toBe("Done.");
      // The limited model is tried once; the step after the tool call does not return to it.
      expect(served.filter((model) => model === FIRST)).toHaveLength(1);
      expect(served.slice(-2)).toEqual([SECOND, SECOND]);

      // Mastra resolves models again for the next turn, which skips the cooling model.
      const next = new RequestContext(requestContext.entries());
      served.length = 0;
      await ask(definition, next);
      expect(served).toEqual([SECOND]);
    });
  }

  it("gives a delegated agent its own route and leaves the caller's in place", async () => {
    const { served, requestContext } = workspace([FIRST], {
      name: "agent-helper",
      arguments: '{"prompt":"Check it."}',
    });
    let session: unknown;
    let task: unknown;
    const { text } = await ask(
      { model: SECOND, backgroundTurns: false, agents: ["helper"] },
      requestContext,
      {
        helper: {
          description: "Checks things.",
          instructions: "Check.",
          ambientTools: false,
          codeMode: false,
          workspace: () => undefined,
          model: [FIRST, OTHER],
          backgroundTurns: false,
          tools: () => (args) => {
            session = args.requestContext.get(MASTRA_AI_DECIDE_SESSION_KEY);
            task = args.requestContext.get(MASTRA_MODEL_ROUTING_INPUT_KEY);
            return {};
          },
        },
      },
    );
    expect(text).toContain("Done.");
    expect(served).toEqual([SECOND, FIRST, OTHER, SECOND]);
    expect(task).toEqual({ messages: [{ role: "user", content: "Check it." }] });
    expect(session === undefined || (session as { agent?: string }).agent === "call-1").toBe(true);
    expect(routeOf(requestContext).model).toBe(SECOND);
  });

  it("uses only the model a request picks, unless the agent keeps its own", async () => {
    const picked = workspace([]);
    picked.requestContext.set(MASTRA_MODEL_OVERRIDE_KEY, OTHER);
    await ask({ model: [FIRST, SECOND] }, picked.requestContext);
    expect(picked.served).toEqual([OTHER]);

    const kept = workspace([FIRST]);
    kept.requestContext.set(MASTRA_MODEL_OVERRIDE_KEY, OTHER);
    await ask({ model: [FIRST, SECOND], modelOverride: false }, kept.requestContext);
    expect(kept.served.at(-1)).toBe(SECOND);
    expect(kept.served).not.toContain(OTHER);
  });

  it("gives a completion check its own models without changing the run's route", async () => {
    const { requestContext } = workspace([]);
    let review: ModelWithRetries[] = [];
    const scorer = createScorer({ id: "reviewed", description: "Reviewed." });
    await ask(
      {
        model: FIRST,
        isTaskComplete: (run) => ({
          scorers: [
            scorer.generateScore(async () => {
              review = await run.models(SECOND, OTHER);
              return 1;
            }),
          ],
        }),
      },
      requestContext,
    );
    // One entry, because the engine moves between the listed models itself.
    expect(review.map(({ id, maxRetries }) => ({ id, maxRetries }))).toEqual([
      { id: SECOND, maxRetries: 0 },
    ]);
    expect(routeOf(requestContext).model).toBe(FIRST);
  });
});
