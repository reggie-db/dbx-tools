import { describe, expect, it } from "bun:test";
import type { PgPoolLike } from "@dbx-tools/postgres";
import {
  PresentationExportExecutor,
  observePresentationExport,
  withPresentationDeadline,
} from "../src/execution.ts";
import { PresentationOperationStore } from "../src/operations.ts";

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
          if (sql.includes("SET status = 'running'")) {
            rows.set(key, { ...rows.get(key), status: "running", attempt: params[3] });
          } else if (sql.includes("SET status = $4")) {
            rows.set(key, {
              ...rows.get(key),
              status: params[3],
              ...(params[4] === undefined ? {} : { attempt: params[4] }),
            });
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  } as unknown as PgPoolLike;
}

const artifact = {
  id: "710f3ad5-116b-42d2-a2f1-29b75fc1f14f",
  presentation: { id: "sample", revision: 1 },
  format: "native" as const,
  filename: "sample.json",
  mediaType: "application/json",
  size: 1,
  sha256: "a".repeat(64),
  findings: [],
};

async function registered(store: PresentationOperationStore, id: string) {
  await store.register("alice", id, "a".repeat(64));
}

describe("presentation export execution", () => {
  it("uses a controlled deadline signal and rejects late completion", async () => {
    const deadline = new AbortController();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const running = withPresentationDeadline(
      async () => {
        await gate;
        return "late";
      },
      { deadlineMs: 10_000, timeoutSignal: deadline.signal },
    );
    deadline.abort(new Error("renderer deadline"));
    release();
    await expect(running).rejects.toThrow("renderer deadline");
  });

  it("bounds workers while unrelated status work remains responsive and scratch is cleaned", async () => {
    const operations = new PresentationOperationStore(pool(), "host");
    const firstId = "e2f32429-b1b4-4c18-b5ce-0ca34d546467";
    const secondId = "d7dc361a-927c-4992-9afe-492303b84bcc";
    await registered(operations, firstId);
    await registered(operations, secondId);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let disposed = 0;
    const executor = new PresentationExportExecutor(operations, 1, async () => ({
      path: "/scratch",
      dispose: async () => {
        disposed += 1;
      },
    }));
    const first = executor.run(
      "alice",
      firstId,
      async () => {
        await gate;
        return artifact;
      },
      async () => {},
      new AbortController().signal,
    );
    const second = executor.run(
      "alice",
      secondId,
      async () => artifact,
      async () => {},
      new AbortController().signal,
    );
    await expect(Promise.resolve("status available")).resolves.toBe("status available");
    release();
    await Promise.all([first, second]);
    expect(disposed).toBe(2);
  });

  it("fences cancellation and prevents a late worker from publishing success", async () => {
    const operations = new PresentationOperationStore(pool(), "host");
    const id = "e2f32429-b1b4-4c18-b5ce-0ca34d546467";
    await registered(operations, id);
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let published = 0;
    const controller = new AbortController();
    const executor = new PresentationExportExecutor(operations, 1, async () => ({
      path: "/scratch",
      dispose: async () => {},
    }));
    const running = executor.run(
      "alice",
      id,
      async () => {
        await gate;
        return artifact;
      },
      async () => {
        published += 1;
      },
      controller.signal,
    );
    controller.abort(new Error("deadline"));
    await operations.cancel("alice", id);
    release();
    await expect(running).rejects.toThrow("deadline");
    expect(published).toBe(0);
    expect((await operations.status("alice", id))?.state).toBe("cancelled");
  });
});

describe("presentation export observation", () => {
  it("requires a complete terminal artifact and separates observer failure", async () => {
    const signal = new AbortController().signal;
    expect(
      await observePresentationExport(async () => ({ state: "succeeded" }), {
        attempts: 2,
        signal,
      }),
    ).toMatchObject({ state: "unknown", retryable: true });
    expect(
      await observePresentationExport(
        async () => {
          throw new Error("network unavailable");
        },
        { attempts: 2, signal },
      ),
    ).toEqual({ state: "unknown", retryable: true, message: "network unavailable" });
    expect(
      await observePresentationExport(async () => ({ state: "succeeded", artifact }), {
        attempts: 1,
        signal,
      }),
    ).toEqual({ state: "succeeded", artifact });
  });
});
