import { describe, expect, it } from "bun:test";
import type { PgPoolLike } from "@dbx-tools/postgres";
import { PresentationOperationStore } from "@dbx-tools/presentation";
import {
  PresentationExportRequestSchema,
  type PresentationRevision,
} from "@dbx-tools/shared-presentation";
import {
  createPresentationExportWorkflow,
  startPresentationExport,
  type PresentationExportWorkflowOperations,
} from "../src/export-workflow.ts";

function pool(): PgPoolLike {
  const rows = new Map<string, any>();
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
              request_digest: params[3],
              workflow_id: null,
              status: "pending",
              attempt: 0,
            });
          }
          if (sql.includes("SET workflow_id = $4")) {
            rows.set(key, { ...rows.get(key), workflow_id: params[3] });
          }
          if (sql.includes("SET status = $4")) {
            rows.set(key, {
              ...rows.get(key),
              status: params[3],
              attempt: params[4],
            });
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  } as unknown as PgPoolLike;
}

const request = PresentationExportRequestSchema.parse({
  operationId: "e2f32429-b1b4-4c18-b5ce-0ca34d546467",
  requestId: "d7dc361a-927c-4992-9afe-492303b84bcc",
  presentation: { id: "sample", revision: 1 },
  format: "native",
});

function revision(value: number, title: string): PresentationRevision {
  return {
    presentation: { id: "sample", revision: value },
    document: {
      deck: {
        schemaVersion: 1,
        id: "sample",
        title,
        theme: "simple",
        sections: [],
        assets: {},
        revision: value,
        createdAt: "2026-12-07T00:00:00.000Z",
        updatedAt: "2026-12-07T00:00:00.000Z",
      },
      slides: {},
    },
  };
}

describe("presentation export workflow", () => {
  it("pins one accepted revision and deduplicates duplicate starts", async () => {
    let current = revision(1, "Pinned");
    let renders = 0;
    let renderedTitle = "";
    let renderStarted!: () => void;
    const started = new Promise<void>((resolve) => {
      renderStarted = resolve;
    });
    const operations = {
      load: async () => current,
      render: async (_scope, input, pinned) => {
        renders += 1;
        renderedTitle = pinned.document.deck.title;
        renderStarted();
        return {
          id: "710f3ad5-116b-42d2-a2f1-29b75fc1f14f",
          presentation: input.presentation,
          format: input.format,
          filename: "sample.zip",
          mediaType: "application/zip",
          size: 1,
          sha256: "a".repeat(64),
          findings: [],
        };
      },
    } satisfies PresentationExportWorkflowOperations;
    const workflow = createPresentationExportWorkflow(operations);
    const operationStore = new PresentationOperationStore(pool(), "host");
    const first = await startPresentationExport(
      workflow,
      operationStore,
      operations,
      "alice",
      request,
    );
    current = revision(2, "Edited while exporting");
    await started;
    const duplicate = await startPresentationExport(
      workflow,
      operationStore,
      operations,
      "alice",
      request,
    );
    expect(first.workflowId).toBe(request.operationId);
    expect(duplicate.workflowId).toBe(request.operationId);
    expect(renders).toBe(1);
    expect(renderedTitle).toBe("Pinned");
  });
});
