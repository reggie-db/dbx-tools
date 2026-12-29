import assert from "node:assert/strict";
import { once } from "node:events";
import { describe, it } from "node:test";
import { getCallerContext, type WorkspaceClient } from "@databricks/appkit";
import { type CallerUser, CredentialExpiry, MASTRA_USER_KEY } from "@dbx-tools/appkit";
import { poll } from "@dbx-tools/shared-core";
import {
  GENERATOR_BASE_PATH,
  GeneratorPluginClient,
  type BrandGenerationRun,
  type BrandGenerationStreamOptions,
} from "@dbx-tools/shared-generator";
import { Mastra } from "@mastra/core/mastra";
import { MASTRA_RESOURCE_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";
import { getWorkflowStepOutput } from "@mastra/core/workflows";
import express from "express";
import { brand, location, plan, request } from "./fixtures.ts";
import { GeneratorPlugin } from "../index.ts";
import type { BrandResearch } from "../src/research.ts";
import {
  BRAND_WORKFLOW_KEY,
  BRAND_WORKFLOW_STEPS,
  createBrandGenerationWorkflow,
  createGeneratorWorkflow,
  type BrandWorkflowOperations,
  type GeneratorWorkflowOperations,
} from "../src/workflow.ts";

const research: BrandResearch = {
  answer: "Acme makes engineering tools.",
  model: "test-model",
  sources: [{ url: "https://acme.example/", fetched: true, content: "Acme" }],
  officialPageUrl: "https://acme.example/",
  visualReferences: [],
};

function brandOperations(
  overrides: Partial<BrandWorkflowOperations> = {},
): BrandWorkflowOperations {
  return {
    researchBrand: async () => research,
    synthesizeBrand: async () => brand,
    ...overrides,
  };
}

function fakeOperations(calls: string[]): GeneratorWorkflowOperations {
  const kpiResearch = {
    kpis: plan.metrics.map(({ aggregation: _aggregation, column: _column, ...metric }) => metric),
    sources: [{ url: "https://example.com/kpi", fetched: true }],
  };
  return {
    async generateBrand() {
      calls.push("brand");
      return brand;
    },
    async researchKpis() {
      calls.push("kpis");
      return kpiResearch;
    },
    async planData() {
      calls.push("plan");
      return plan;
    },
    async provisionSchema() {
      calls.push("schema");
      return location;
    },
    async materializeData() {
      calls.push("data");
      return {
        tables: [`${location.fullName}.${plan.table}`],
        validationStatements: { avg_resolution_hours: "statement-1" },
      };
    },
    async createDashboard() {
      calls.push("dashboard");
      return { dashboardId: "dashboard-1", companionGenie: "AUTO" };
    },
    async createGenie() {
      calls.push("genie");
      return { spaceId: "space-1", title: "Acme support operations" };
    },
  };
}

async function runApproved(presentation: "dashboard" | "genie") {
  const calls: string[] = [];
  const workflow = createGeneratorWorkflow(fakeOperations(calls), { approval: false });
  const run = await workflow.createRun();
  const result = await run.start({
    inputData: { ...request, presentation },
  });
  assert.equal(result.status, "success");
  return { calls, result: result.status === "success" ? result.result : undefined };
}

async function withBrandServer(
  operations: BrandWorkflowOperations,
  test: (client: GeneratorPluginClient) => Promise<void>,
  rememberBrand: (userKey: string) => Promise<void> = async () => undefined,
  storage = new InMemoryStore(),
): Promise<void> {
  const plugin = new GeneratorPlugin({});
  const brandWorkflow = createBrandGenerationWorkflow(operations, rememberBrand);
  const mastra = new Mastra({
    storage,
    workflows: { [BRAND_WORKFLOW_KEY]: brandWorkflow },
    logger: false,
  });
  Object.assign(plugin, { operations, brandWorkflow, requireMastra: () => mastra });
  const app = express();
  const router = express.Router();
  app.use(express.json());
  // Stand in for the front door, which identifies every caller.
  app.use((req, _res, next) => {
    req.headers["x-forwarded-user"] ??= "development";
    next();
  });
  plugin.injectRoutes(router);
  app.use(GENERATOR_BASE_PATH, router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    await test(
      new GeneratorPluginClient({
        basePath: `http://127.0.0.1:${address.port}${GENERATOR_BASE_PATH}`,
      }),
    );
  } finally {
    await mastra.shutdown();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}

async function finishedRun(
  client: GeneratorPluginClient,
  options: BrandGenerationStreamOptions = {},
): Promise<BrandGenerationRun> {
  let completed: BrandGenerationRun | null = null;
  for await (const snapshot of poll(() => client.brandRun(options), {
    intervalMs: 1,
    predicate: (snapshot) => snapshot?.status === "running",
  })) {
    completed = snapshot;
  }
  assert.ok(completed);
  return completed;
}

describe("generator workflow", () => {
  it("reads completed runs after recreating the plugin and native Mastra host", async () => {
    const storage = new InMemoryStore();
    let runId = "";
    await withBrandServer(
      brandOperations(),
      async (client) => {
        runId = (await client.startBrandRun({ name: "Acme" })).id;
        assert.equal((await finishedRun(client)).status, "complete");
      },
      undefined,
      storage,
    );
    await withBrandServer(
      brandOperations({
        researchBrand: async () => {
          throw new Error("Completed work must not run again");
        },
      }),
      async (client) => {
        const restored = await client.brandRun();
        assert.equal(restored?.id, runId);
        assert.equal(restored?.status, "complete");
        assert.equal(restored?.events.at(-1)?.type, "result");
      },
      undefined,
      storage,
    );
  });

  it("retries synthesis without repeating completed research", async () => {
    let researchCalls = 0;
    let synthesisCalls = 0;
    await withBrandServer(
      brandOperations({
        researchBrand: async () => {
          researchCalls += 1;
          return research;
        },
        synthesizeBrand: async () => {
          synthesisCalls += 1;
          if (synthesisCalls === 1) throw new Error("Temporary provider failure");
          return brand;
        },
      }),
      async (client) => {
        await client.startBrandRun({ name: "Acme" });
        const completed = await finishedRun(client);
        assert.equal(completed.status, "complete");
        assert.equal(researchCalls, 1);
        assert.equal(synthesisCalls, 2);
        assert.ok(
          completed.events.some(
            (event) => event.type === "progress" && event.message.includes("Retrying"),
          ),
        );
      },
    );
  });

  it("recovers a serialized in-flight checkpoint in a fresh Mastra instance", async () => {
    let enteredSynthesis: () => void = () => undefined;
    const synthesisStarted = new Promise<void>((resolve) => {
      enteredSynthesis = resolve;
    });
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const imageBytes = new Uint8Array([0, 255, 42, 127]);
    const checkpointHtml = '<link rel="stylesheet" href="/assets/site.css">';
    const checkpointAssets = {
      logo: {
        light: "https://acme.example/logo.svg",
        availability: {
          light: { status: "verified", source: "https://acme.example/logo.svg" },
          dark: { status: "absent" },
        },
      },
      icon: {
        light: "https://acme.example/icon.svg",
        onPrimary: "backed",
        availability: {
          light: { status: "verified", page: "https://acme.example/" },
          dark: { status: "rejected" },
        },
      },
      favicon: "https://acme.example/favicon.ico",
    } as const;
    const original = createBrandGenerationWorkflow(
      brandOperations({
        researchBrand: async (_request, _signal, onProgress) => {
          await onProgress?.({
            type: "progress",
            stage: "search",
            status: "complete",
            message: "Research checkpoint ready",
          });
          return {
            ...research,
            officialPageHtml: checkpointHtml,
            assets: checkpointAssets,
            officialIcon: {
              url: "https://acme.example/favicon.png",
              role: "icon",
              contentType: "image/png",
              data: imageBytes,
              sourceWidth: 32,
              sourceHeight: 32,
              sourceHasAlpha: true,
            },
            visualReferences: [
              {
                platform: "ios",
                appName: "Acme",
                pageUrl: "https://apps.apple.com/acme",
                images: [
                  {
                    url: "https://acme.example/icon.png",
                    contentType: "image/png",
                    data: imageBytes,
                    sourceWidth: 512,
                    sourceHeight: 512,
                    sourceHasAlpha: true,
                  },
                ],
              },
            ],
          };
        },
        synthesizeBrand: async () => {
          enteredSynthesis();
          await gate;
          return brand;
        },
      }),
      async () => undefined,
    );
    const firstStorage = new InMemoryStore();
    const firstHost = new Mastra({
      storage: firstStorage,
      workflows: { [BRAND_WORKFLOW_KEY]: original },
      logger: false,
    });
    const run = await original.createRun({ resourceId: "development" });
    const execution = run.start({
      inputData: { name: "Acme" },
      requestContext: new RequestContext([[MASTRA_RESOURCE_ID_KEY, "development"]]),
    });
    try {
      await synthesisStarted;
      const firstStore = await firstStorage.getStore("workflows");
      const saved = await firstStore?.getWorkflowRunById({
        workflowName: original.id,
        runId: run.runId,
      });
      assert.ok(saved);
      const secondStorage = new InMemoryStore();
      const secondStore = await secondStorage.getStore("workflows");
      assert.ok(secondStore);
      await secondStore.persistWorkflowSnapshot({
        workflowName: original.id,
        runId: run.runId,
        resourceId: "development",
        snapshot: JSON.parse(JSON.stringify(saved.snapshot)),
      });
      const recovered = createBrandGenerationWorkflow(
        brandOperations({
          researchBrand: async () => {
            throw new Error("Checkpointed research must not be repeated");
          },
          synthesizeBrand: async (_request, restoredResearch) => {
            assert.deepEqual(restoredResearch.assets, checkpointAssets);
            assert.equal(restoredResearch.officialPageHtml, checkpointHtml);
            assert.deepEqual(restoredResearch.officialIcon?.data, imageBytes);
            assert.equal(restoredResearch.officialIcon?.sourceWidth, 32);
            assert.equal(restoredResearch.officialIcon?.sourceHasAlpha, true);
            assert.deepEqual(restoredResearch.visualReferences[0]?.images[0]?.data, imageBytes);
            assert.equal(restoredResearch.visualReferences[0]?.images[0]?.sourceWidth, 512);
            assert.equal(restoredResearch.visualReferences[0]?.images[0]?.sourceHasAlpha, true);
            return brand;
          },
        }),
        async () => undefined,
      );
      const secondHost = new Mastra({
        storage: secondStorage,
        workflows: { [BRAND_WORKFLOW_KEY]: recovered },
        logger: false,
        recovery: { workflowGraceMs: 0 },
      });
      try {
        await secondHost.restartAllActiveWorkflowRuns();
        for await (const current of poll(() => recovered.getWorkflowRunById(run.runId), {
          intervalMs: 1,
          predicate: (current) => current?.status === "running",
        })) {
          if (current?.status !== "running") {
            assert.ok(current);
            assert.equal(current.status, "success", JSON.stringify(current.error));
            assert.ok(getWorkflowStepOutput(current, BRAND_WORKFLOW_STEPS.research));
          }
        }
        await withBrandServer(
          brandOperations(),
          async (client) => {
            const restored = await client.brandRun();
            assert.equal(restored?.id, run.runId);
            assert.equal(restored?.status, "complete");
            assert.ok(
              restored.events.some(
                (event) =>
                  event.type === "progress" && event.message === "Research checkpoint ready",
              ),
            );
          },
          undefined,
          secondStorage,
        );
      } finally {
        await secondHost.shutdown();
      }
    } finally {
      release();
      await execution;
      await firstHost.shutdown();
    }
  });

  it("finishes after the original SSE response disconnects", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await withBrandServer(
      brandOperations({
        researchBrand: async (_input, signal, onProgress) => {
          await onProgress?.({
            type: "progress",
            stage: "search",
            status: "running",
            message: "Researching",
          });
          await gate;
          assert.equal(signal?.aborted, false);
          return research;
        },
      }),
      async (client) => {
        const stream = client.generate({ name: "Acme" });
        assert.equal((await stream.next()).value?.type, "progress");
        await stream.return(undefined);
        release();
        const completed = await finishedRun(client);
        assert.equal(completed.status, "complete");
        assert.equal(completed.events.at(-1)?.type, "result");
      },
    );
  });

  it("cancels through the native workflow rather than through observation", async () => {
    let started: () => void = () => undefined;
    const startedPromise = new Promise<void>((resolve) => {
      started = resolve;
    });
    let generationSignal: AbortSignal | undefined;
    await withBrandServer(
      brandOperations({
        researchBrand: async (_input, signal) =>
          new Promise((_resolve, reject) => {
            generationSignal = signal;
            signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
            started();
          }),
      }),
      async (client) => {
        const run = await client.startBrandRun({ name: "Acme" });
        await startedPromise;
        assert.equal(generationSignal?.aborted, false);
        await client.cancelBrandRun(run.id);
        const completed = await finishedRun(client);
        assert.equal(completed.status, "cancelled");
        assert.equal(generationSignal?.aborted, true);
        assert.ok(!completed.events.some((event) => event.type === "error"));
      },
    );
  });

  it("reports a terminal failure when native generation cannot return a package", async () => {
    await withBrandServer(
      brandOperations({
        synthesizeBrand: async () => {
          throw new Error("Synthesis unavailable");
        },
      }),
      async (client) => {
        await client.startBrandRun({ name: "Acme" });
        const completed = await finishedRun(client);
        assert.equal(completed.status, "error");
        assert.equal(completed.events.at(-1)?.type, "error");
      },
    );
  });

  it("keeps native brand runs alive without an observer and isolates users", async () => {
    const saved: string[] = [];
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const operations = brandOperations();
    operations.researchBrand = async (_request, signal, onProgress) => {
      assert.equal(signal?.aborted, false);
      await onProgress?.({
        type: "progress",
        stage: "visuals",
        status: "warning",
        message: "App listing unavailable; continuing",
      });
      await gate;
      return research;
    };
    await withBrandServer(
      operations,
      async (client) => {
        const asUser = (user: string): BrandGenerationStreamOptions => ({
          fetch: (input, init) =>
            fetch(input, {
              ...init,
              headers: {
                ...Object.fromEntries(new Headers(init?.headers)),
                "x-forwarded-user": user,
              },
            }),
        });
        const firstUser = asUser("first-user");
        const secondUser = asUser("second-user");
        const first = await client.startBrandRun({ name: "Acme" }, firstUser);
        const observer = client.watchBrandRun(first, firstUser);
        await observer.next();
        await observer.return(undefined);
        const tandem = await client.startBrandRun({ name: "Other" }, firstUser);
        const second = await client.startBrandRun({ name: "Acme" }, secondUser);
        assert.notEqual(first.id, tandem.id);
        assert.notEqual(first.id, second.id);
        let deniedStatus: number | undefined;
        await assert.rejects(
          client.cancelBrandRun(first.id, {
            ...secondUser,
            fetch: async (input, init) => {
              const response = await secondUser.fetch!(input, init);
              deniedStatus = response.status;
              return response;
            },
          }),
        );
        assert.equal(deniedStatus, 404);
        release();
        const completed = await finishedRun(client, { ...firstUser, runId: first.id });
        assert.equal(completed.status, "complete");
        assert.equal(completed.events.at(-1)?.type, "result");
        assert.ok(
          completed.events.some((event) => event.type === "progress" && event.status === "warning"),
        );
        assert.equal(
          (await finishedRun(client, { ...firstUser, runId: tandem.id })).status,
          "complete",
        );
        assert.equal((await finishedRun(client, secondUser)).status, "complete");
        assert.ok(saved.includes("first-user"));
        assert.ok(saved.includes("second-user"));
      },
      async (userKey) => {
        saved.push(userKey);
      },
    );
  });

  it("keeps a successful result when saving history fails", async () => {
    await withBrandServer(
      brandOperations(),
      async (client) => {
        await client.startBrandRun({ name: "Acme" });
        const completed = await finishedRun(client);
        assert.equal(completed.status, "complete");
        assert.ok(
          completed.events.some((event) => event.type === "progress" && event.status === "warning"),
        );
        assert.equal(completed.events.at(-1)?.type, "result");
      },
      async () => {
        throw new Error("History unavailable");
      },
    );
  });
  it("suspends before mutations by default", async () => {
    const calls: string[] = [];
    const workflow = createGeneratorWorkflow(fakeOperations(calls));
    const run = await workflow.createRun();
    const result = await run.start({ inputData: request });
    assert.equal(result.status, "suspended");
    assert.deepEqual(calls, ["brand", "kpis", "plan"]);
  });

  it("pauses before a mutation until the user continues with a fresh credential", async () => {
    const calls: string[] = [];
    const callers: (string | undefined)[] = [];
    const operations = fakeOperations(calls);
    const workflow = createGeneratorWorkflow(
      {
        ...operations,
        provisionSchema: async (...args) => {
          callers.push(getCallerContext()?.principal.userId);
          return operations.provisionSchema(...args);
        },
      },
      { approval: false },
    );
    const mastra = new Mastra({
      workflows: { assets: workflow },
      storage: new InMemoryStore(),
      logger: false,
    });
    const context = (lifetimeMs: number) => {
      const requestContext = new RequestContext();
      requestContext.set(MASTRA_USER_KEY, {
        id: "alice",
        executionContext: {
          client: { authenticate: async () => {} } as unknown as WorkspaceClient,
          principal: { type: "user", userId: "alice" },
          workspaceId: Promise.resolve("1"),
        },
        expiry: new CredentialExpiry(Date.now() + lifetimeMs),
      } satisfies CallerUser);
      return requestContext;
    };

    const run = await mastra.getWorkflow("assets").createRun();
    const paused = await run.start({ inputData: request, requestContext: context(60_000) });
    assert.equal(paused.status, "suspended");
    assert.deepEqual(calls, ["brand", "kpis", "plan"]);

    const resumed = await run.resume({
      step: "provision-schema",
      resumeData: { reauthorized: true },
      requestContext: context(60 * 60_000),
    });
    assert.equal(resumed.status, "success");
    assert.equal(calls.filter((call) => call === "schema").length, 1);
    assert.deepEqual(callers, ["alice"]);
  });

  it("uses dashboard companion Genie after approval", async () => {
    const { calls, result } = await runApproved("dashboard");
    assert.deepEqual(calls, ["brand", "kpis", "plan", "schema", "data", "dashboard"]);
    assert.equal(result?.dashboard?.companionGenie, "AUTO");
    assert.equal(result?.genie, undefined);
  });

  it("creates standalone Genie only when no dashboard is requested", async () => {
    const { calls, result } = await runApproved("genie");
    assert.deepEqual(calls, ["brand", "kpis", "plan", "schema", "data", "genie"]);
    assert.equal(result?.dashboard, undefined);
    assert.equal(result?.genie?.spaceId, "space-1");
  });
});
