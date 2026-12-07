import { describe, expect, it } from "bun:test";
import type { PgPoolLike } from "@dbx-tools/postgres";
import { PresentationOperationStore } from "../src/operations.ts";

function poolFixture(): PgPoolLike {
  const rows = new Map<
    string,
    {
      request_digest: string;
      workflow_id: string | null;
      status: "pending";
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
            const current = rows.get(key)!;
            rows.set(key, { ...current, workflow_id: params[3] as string });
          }
          if (sql.includes("SET status = $4")) {
            const current = rows.get(key)!;
            rows.set(key, {
              ...current,
              status: params[3] as "pending",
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

describe("presentation operation scope", () => {
  it("returns idempotent status only inside the authorized scope", async () => {
    const store = new PresentationOperationStore(poolFixture(), "host");
    const operationId = "d7dc361a-927c-4992-9afe-492303b84bcc";
    const digest = "a".repeat(64);
    expect(await store.register("alice", operationId, digest)).toEqual({
      operation: { id: operationId },
      state: "pending",
      attempt: 0,
    });
    expect(await store.register("alice", operationId, digest)).toEqual({
      operation: { id: operationId },
      state: "pending",
      attempt: 0,
    });
    expect(await store.status("bob", operationId)).toBeUndefined();
    await expect(store.register("alice", operationId, "b".repeat(64))).rejects.toThrow("reused");
  });

  it("persists a run id before start and reconciles a lost start acknowledgment", async () => {
    const store = new PresentationOperationStore(poolFixture(), "host");
    const operationId = "d7dc361a-927c-4992-9afe-492303b84bcc";
    const digest = "a".repeat(64);
    const first = await store.ensureWorkflow("alice", operationId, digest, () => "run-1");
    expect(first.workflowId).toBe("run-1");
    const retried = await store.ensureWorkflow("alice", operationId, digest, () => "run-2");
    expect(retried.workflowId).toBe("run-1");

    let nativeState: "not-started" | "running" | "succeeded" = "not-started";
    let starts = 0;
    const lifecycle = {
      inspect: async () => nativeState,
      start: async () => {
        starts += 1;
        nativeState = "running";
      },
    };
    expect(await store.reconcile("alice", operationId, lifecycle)).toMatchObject({
      state: "running",
      attempt: 1,
      workflowId: "run-1",
    });
    expect(await store.reconcile("alice", operationId, lifecycle)).toMatchObject({
      state: "running",
      attempt: 1,
    });
    expect(starts).toBe(1);
    nativeState = "succeeded";
    expect(await store.reconcile("alice", operationId, lifecycle)).toMatchObject({
      state: "succeeded",
      attempt: 1,
    });
  });
});
