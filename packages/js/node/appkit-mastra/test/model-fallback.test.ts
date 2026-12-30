import { afterEach, describe, expect, it } from "bun:test";
import type { WorkspaceClient } from "@databricks/appkit";
import { type CallerUser, MASTRA_AUTH_MODE_KEY, MASTRA_USER_KEY } from "@dbx-tools/appkit";
import { logger } from "@dbx-tools/shared-core";
import type { ModelWithRetries } from "@mastra/core/agent";
import { createScorer } from "@mastra/core/evals";
import { Mastra } from "@mastra/core/mastra";
import { MASTRA_RESOURCE_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";

import { type AnyMastraAgentDefinition, buildAgents } from "../src/agents.ts";
import { closeModelCatalogs } from "../src/model.ts";
import {
  MASTRA_MODEL_OVERRIDE_KEY,
  MASTRA_MODEL_ROUTE_KEY,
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
function workspace(limited: readonly string[]) {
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

async function ask(definition: Partial<AnyMastraAgentDefinition>, requestContext: RequestContext) {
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
    expect(review.map(({ id }) => id)).toEqual([SECOND, OTHER]);
    expect(routeOf(requestContext).model).toBe(FIRST);
  });
});
