import { describe, expect, it } from "bun:test";
import type { PgPoolLike } from "@dbx-tools/postgres";
import { PresentationOperationStore } from "@dbx-tools/presentation";
import {
  PresentationGenerationRequestSchema,
  type PresentationDocument,
} from "@dbx-tools/shared-presentation";
import { MASTRA_RESOURCE_ID_KEY, RequestContext } from "@mastra/core/request-context";
import {
  PRESENTATION_GENERATION_WORKFLOW_KEY,
  createPresentationGenerationWorkflow,
  presentationGenerationRequestDigest,
  registerPresentationGenerationWorkflow,
  startPresentationGeneration,
  type PresentationGenerationWorkflowOperations,
} from "../src/workflow.ts";

function operationPool(): PgPoolLike {
  const rows = new Map<
    string,
    {
      request_digest: string;
      workflow_id: string | null;
      status: "pending" | "running" | "succeeded" | "failed" | "cancelled";
      attempt: number;
    }
  >();
  return {
    async connect() {
      return {
        async query(sql: string, params: unknown[] = []) {
          const key = params.slice(0, 3).join("/");
          if (sql.startsWith("SELECT request_digest")) {
            const row = rows.get(key);
            return { rows: row ? [row] : [] };
          }
          if (sql.startsWith("INSERT INTO dbx_presentation_operations")) {
            rows.set(key, {
              request_digest: params[3] as string,
              workflow_id: null,
              status: "pending",
              attempt: 0,
            });
          }
          if (sql.includes("SET workflow_id = $4")) {
            rows.set(key, { ...rows.get(key)!, workflow_id: params[3] as string });
          }
          if (sql.includes("SET status = $4")) {
            rows.set(key, {
              ...rows.get(key)!,
              status: params[3] as "running" | "succeeded" | "failed" | "cancelled",
              attempt: params[4] as number,
            });
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  } as unknown as PgPoolLike;
}

const document: PresentationDocument = {
  deck: {
    schemaVersion: 1,
    id: "generated",
    title: "Generated",
    theme: "simple",
    sections: [],
    assets: {},
    revision: 0,
    createdAt: "2026-12-07T00:00:00.000Z",
    updatedAt: "2026-12-07T00:00:00.000Z",
  },
  slides: {},
};

const request = PresentationGenerationRequestSchema.parse({
  operationId: "e2f32429-b1b4-4c18-b5ce-0ca34d546467",
  requestId: "d7dc361a-927c-4992-9afe-492303b84bcc",
  brief: "Create an editable architecture presentation.",
  brand: { name: "Fixture" },
});

function context(): RequestContext {
  const value = new RequestContext();
  value.set(MASTRA_RESOURCE_ID_KEY, "alice");
  return value;
}

function operations(
  overrides: Partial<PresentationGenerationWorkflowOperations> = {},
): PresentationGenerationWorkflowOperations {
  return {
    compose: async () => document,
    validate: async () => [],
    publish: async (_scope, input) => ({
      status: "accepted",
      presentation: {
        id: input.presentation?.id ?? document.deck.id,
        revision: (input.presentation?.revision ?? -1) + 1,
      },
    }),
    ...overrides,
  };
}

describe("presentation generation workflow", () => {
  it("registers and publishes one validated editable candidate", async () => {
    const calls: string[] = [];
    const workflow = registerPresentationGenerationWorkflow(
      {
        registerWorkflow(key) {
          calls.push(key);
        },
      },
      operations(),
    );
    expect(calls).toEqual([PRESENTATION_GENERATION_WORKFLOW_KEY]);
    const run = await workflow.createRun();
    const result = await run.start({ inputData: request, requestContext: context() });
    expect(result.status).toBe("success");
    if (result.status === "success") {
      expect(result.result.result).toEqual({
        status: "accepted",
        presentation: { id: "generated", revision: 0 },
      });
    }
  });

  it("rejects missing model behavior, unsafe documents, and blocking limits", async () => {
    expect(PresentationGenerationRequestSchema.safeParse({ ...request, brief: "" }).success).toBe(
      false,
    );
    const missingModel = createPresentationGenerationWorkflow(
      operations({
        compose: async () => {
          throw new Error("No generation model is configured.");
        },
      }),
    );
    expect(
      (
        await (
          await missingModel.createRun()
        ).start({
          inputData: request,
          requestContext: context(),
        })
      ).status,
    ).toBe("failed");

    const unsafe = createPresentationGenerationWorkflow(
      operations({
        compose: async () =>
          ({
            ...document,
            deck: { ...document.deck, html: { markup: "<script>unsafe()</script>" } },
          }) as PresentationDocument,
      }),
    );
    expect(
      (
        await (
          await unsafe.createRun()
        ).start({
          inputData: request,
          requestContext: context(),
        })
      ).status,
    ).toBe("failed");

    let published = false;
    const limited = createPresentationGenerationWorkflow(
      operations({
        validate: async () => [
          {
            code: "content_limit",
            severity: "error",
            message: "Generated content exceeds the configured limit.",
          },
        ],
        publish: async () => {
          published = true;
          return { status: "accepted", presentation: { id: "generated", revision: 0 } };
        },
      }),
    );
    expect(
      (
        await (
          await limited.createRun()
        ).start({
          inputData: request,
          requestContext: context(),
        })
      ).status,
    ).toBe("failed");
    expect(published).toBe(false);
  });

  it("propagates cancellation and preserves a human edit race as a conflict", async () => {
    let composeStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      composeStarted = resolve;
    });
    const workflow = createPresentationGenerationWorkflow(
      operations({
        compose: async (_input, signal) => {
          composeStarted();
          await new Promise<void>((_resolve, reject) => {
            signal?.addEventListener("abort", () => reject(signal.reason), { once: true });
          });
          return document;
        },
      }),
    );
    const run = await workflow.createRun();
    const result = run.start({ inputData: request, requestContext: context() });
    await started;
    await run.cancel();
    expect((await result).status as string).toBe("canceled");

    const race = createPresentationGenerationWorkflow(
      operations({
        publish: async () => ({
          status: "conflict",
          presentation: { id: "generated", revision: 4 },
        }),
      }),
    );
    const raced = await (
      await race.createRun()
    ).start({
      inputData: { ...request, presentation: { id: "generated", revision: 3 } },
      requestContext: context(),
    });
    expect(raced.status).toBe("success");
    if (raced.status === "success") {
      expect(raced.result.result).toEqual({
        status: "conflict",
        presentation: { id: "generated", revision: 4 },
      });
    }
  });

  it("persists the native run before start and reuses it after a lost acknowledgment", async () => {
    let compositions = 0;
    let composed!: () => void;
    const compositionStarted = new Promise<void>((resolve) => {
      composed = resolve;
    });
    const workflow = createPresentationGenerationWorkflow(
      operations({
        compose: async () => {
          compositions += 1;
          composed();
          return document;
        },
      }),
    );
    const store = new PresentationOperationStore(operationPool(), "host");
    await store.ensureWorkflow(
      "alice",
      request.operationId,
      presentationGenerationRequestDigest(request),
      () => request.operationId,
    );
    const started = await startPresentationGeneration(workflow, store, "alice", request);
    expect(started.workflowId).toBe(request.operationId);
    await compositionStarted;
    const retried = await startPresentationGeneration(workflow, store, "alice", request);
    expect(retried.workflowId).toBe(request.operationId);
    expect(compositions).toBe(1);
  });
});
