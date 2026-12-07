import { describe, expect, it } from "bun:test";
import type { PgPoolLike } from "@dbx-tools/postgres";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import type {
  PresentationLimits,
  PresentationRuntime,
  PresentationVolatileConfig,
} from "../src/runtime.ts";
import { validatePresentationHostConfig, validatePresentationRuntime } from "../src/runtime.ts";
import {
  PresentationStore,
  initializePresentationStore,
  provisionPresentationStore,
} from "../src/store.ts";

const document = {
  deck: {
    schemaVersion: 1,
    id: "sample",
    title: "Sample",
    theme: "simple",
    sections: [],
    assets: {},
    revision: 0,
    createdAt: "2026-12-07T00:00:00.000Z",
    updatedAt: "2026-12-07T00:00:00.000Z",
  },
  slides: {},
};

function poolFixture(
  queries: { sql: string; params: unknown[] }[] = [],
  commit?: () => void,
  failSql?: string,
): PgPoolLike {
  const heads = new Map<string, { revision: number; path: string; digest: string }>();
  const requests = new Map<
    string,
    { revision: number; digest: string; inverse_path: string | null; inverse_digest: string | null }
  >();
  const revisions = new Set<string>();
  const candidates = new Map<
    string,
    {
      path: string;
      digest: string;
      inverse_path: string | null;
      inverse_digest: string | null;
      state: "writing" | "ready" | "collecting" | "published";
      created_at: Date;
      protected_until: Date;
    }
  >();
  const composite = (params: unknown[]) => params.slice(0, 3).join("/");
  return {
    async connect() {
      return {
        async query(sql: string, params: unknown[] = []) {
          queries.push({ sql, params });
          if (sql === "COMMIT") commit?.();
          if (failSql && sql.includes(failSql)) throw new Error(`Injected failure: ${failSql}`);
          const identity = composite(params);
          if (sql.includes("SELECT revision, path, digest FROM dbx_presentation_heads")) {
            const head = heads.get(identity);
            return { rows: head ? [head] : [] };
          }
          if (
            sql.includes(
              "SELECT digest, revision, inverse_path, inverse_digest FROM dbx_presentation_requests",
            )
          ) {
            const request = requests.get(`${identity}/${params[3]}`);
            return { rows: request ? [request] : [] };
          }
          if (
            sql.includes(
              "SELECT path, digest, inverse_path, inverse_digest, state FROM dbx_presentation_candidates",
            )
          ) {
            if (sql.includes("path = $4")) {
              const candidate = candidates.get(`${identity}/${params[3]}`);
              return { rows: candidate ? [candidate] : [] };
            }
            const cutoff = params[3] as Date;
            const now = params[4] as Date;
            return {
              rows: [...candidates.entries()]
                .filter(
                  ([candidateKey, candidate]) =>
                    candidateKey.startsWith(`${identity}/`) &&
                    (candidate.state === "writing" || candidate.state === "ready") &&
                    candidate.created_at <= cutoff &&
                    candidate.protected_until <= now &&
                    !revisions.has(`${identity}/${candidate.path}`),
                )
                .map(([, candidate]) => candidate),
            };
          }
          if (sql.startsWith("INSERT INTO dbx_presentation_candidates")) {
            candidates.set(`${identity}/${params[3]}`, {
              path: params[3] as string,
              digest: params[4] as string,
              inverse_path: params[5] as string | null,
              inverse_digest: params[6] as string | null,
              state: "writing",
              created_at: params[7] as Date,
              protected_until: params[8] as Date,
            });
          }
          if (sql.startsWith("UPDATE dbx_presentation_candidates SET state")) {
            const candidate = candidates.get(`${identity}/${params[3]}`);
            if (candidate) {
              candidate.state = sql.includes("'ready'")
                ? "ready"
                : sql.includes("'published'")
                  ? "published"
                  : "collecting";
            }
          }
          if (sql.startsWith("DELETE FROM dbx_presentation_candidates")) {
            candidates.delete(`${identity}/${params[3]}`);
          }
          if (sql.startsWith("INSERT INTO dbx_presentation_revisions")) {
            revisions.add(`${identity}/${params[4]}`);
          }
          if (sql.startsWith("INSERT INTO dbx_presentation_heads")) {
            heads.set(identity, {
              revision: params[3] as number,
              path: params[4] as string,
              digest: params[5] as string,
            });
          }
          if (sql.startsWith("INSERT INTO dbx_presentation_requests")) {
            requests.set(`${identity}/${params[3]}`, {
              digest: params[4] as string,
              revision: params[5] as number,
              inverse_path: params[6] as string | null,
              inverse_digest: params[7] as string | null,
            });
          }
          return { rows: [] };
        },
        release() {},
      };
    },
  } as unknown as PgPoolLike;
}

const limits: PresentationLimits = {
  maxDocumentBytes: 1024 * 1024,
  maxAssetBytes: 1024 * 1024,
  maxArtifactBytes: 1024 * 1024,
  maxConcurrentExports: 2,
  overallDeadlineMs: 60_000,
  stageDeadlineMs: 30_000,
  rendererDeadlineMs: 30_000,
  statusRequestDeadlineMs: 5_000,
};

function runtime(files: MemoryFileSystem, pool: PgPoolLike): PresentationRuntime {
  return {
    durability: "durable",
    namespace: "host",
    files,
    pool,
    topology: "single-host",
    storageConsistency: "complete-read-after-write",
    workflowStorage: { verifyDurable: async () => {} },
    renderers: {
      native: true,
      html: true,
      pptx: true,
      pdf: { available: false, browser: "unavailable" },
    },
    limits,
  };
}

describe("presentation revision publication", () => {
  it("keeps accepted bytes scoped, returns idempotent retries, and rejects changed payloads", async () => {
    const files = new MemoryFileSystem();
    const queries: { sql: string; params: unknown[] }[] = [];
    const pool = poolFixture(queries);
    await provisionPresentationStore(pool);
    const store = new PresentationStore(runtime(files, pool));
    const createId = "e2f32429-b1b4-4c18-b5ce-0ca34d546467";
    const editId = "d7dc361a-927c-4992-9afe-492303b84bcc";
    expect(await store.create("alice", createId, document)).toEqual({
      status: "accepted",
      presentation: { id: "sample", revision: 0 },
    });
    expect(await store.inspect("bob", "sample")).toBeUndefined();
    const edit = {
      presentation: { id: "sample", revision: 0 },
      requestId: editId,
      mutations: [{ op: "deck.set", path: "/title", value: "Updated" }],
    };
    expect(await store.preview("alice", edit, { kind: "human", name: "Alice" })).toEqual({
      base: { id: "sample", revision: 0 },
      affectedSlideIds: [],
      affectedObjectIds: [],
      findings: [],
    });
    expect((await store.inspect("alice", "sample"))?.presentation.revision).toBe(0);
    expect(await store.apply("alice", edit, { kind: "human", name: "Alice" })).toEqual({
      status: "accepted",
      presentation: { id: "sample", revision: 1 },
      inverse: [{ op: "deck.set", path: "/title", value: "Sample" }],
    });
    const requestInsert = queries.find(
      ({ sql, params }) =>
        sql.startsWith("INSERT INTO dbx_presentation_requests") && params[3] === editId,
    );
    expect(requestInsert?.sql).toContain("inverse_path, inverse_digest");
    expect(requestInsert?.sql).not.toContain("outcome");
    expect(requestInsert?.params[6]).toMatch(/\.inverse\.json$/);
    expect(requestInsert?.params[7]).toMatch(/^[a-f0-9]{64}$/);
    expect(requestInsert?.params).not.toContain("Sample");
    expect((await store.inspect("alice", "sample"))?.document.deck.title).toBe("Updated");
    expect(await store.apply("alice", edit, { kind: "human", name: "Alice" })).toEqual({
      status: "accepted",
      presentation: { id: "sample", revision: 1 },
      inverse: [{ op: "deck.set", path: "/title", value: "Sample" }],
    });
    expect(
      await store.apply(
        "alice",
        { ...edit, requestId: crypto.randomUUID() },
        { kind: "human", name: "Alice" },
      ),
    ).toEqual({ status: "conflict", presentation: { id: "sample", revision: 1 } });
    await expect(
      store.apply(
        "alice",
        { ...edit, mutations: [{ op: "deck.set", path: "/title", value: "Other" }] },
        { kind: "human", name: "Alice" },
      ),
    ).rejects.toThrow("reused");
    expect(await store.create("alice", createId, document)).toEqual({
      status: "accepted",
      presentation: { id: "sample", revision: 0 },
    });
    expect(await store.validate("alice", "sample")).toEqual({
      presentation: { id: "sample", revision: 1 },
      findings: [],
    });
    await expect(store.preview("alice", edit, { kind: "human", name: "Alice" })).rejects.toThrow(
      "stale",
    );
    const undo = {
      presentation: { id: "sample", revision: 1 },
      sourceRequestId: editId,
      requestId: crypto.randomUUID(),
    };
    expect(await store.undo("alice", undo, { kind: "human", name: "Alice" })).toMatchObject({
      status: "accepted",
      presentation: { id: "sample", revision: 2 },
    });
    expect((await store.inspect("alice", "sample"))?.document.deck.title).toBe("Sample");
    expect(await store.undo("alice", undo, { kind: "human", name: "Alice" })).toMatchObject({
      status: "accepted",
      presentation: { id: "sample", revision: 2 },
    });
    await expect(store.undo("bob", undo, { kind: "human", name: "Bob" })).rejects.toThrow(
      "source edit",
    );
    const latest = {
      presentation: { id: "sample", revision: 2 },
      requestId: crypto.randomUUID(),
      mutations: [{ op: "deck.set", path: "/title", value: "Latest" }],
    };
    expect(await store.apply("alice", latest, { kind: "human", name: "Alice" })).toMatchObject({
      status: "accepted",
      presentation: { id: "sample", revision: 3 },
    });
    expect(
      await store.undo(
        "alice",
        { ...undo, requestId: crypto.randomUUID() },
        { kind: "human", name: "Alice" },
      ),
    ).toEqual({ status: "conflict", presentation: { id: "sample", revision: 3 } });
    expect((await store.inspect("alice", "sample"))?.document.deck.title).toBe("Latest");
  });

  it("summarizes targeted objects and preserves unrelated slides", async () => {
    const files = new MemoryFileSystem();
    const store = new PresentationStore(runtime(files, poolFixture()));
    const withSlides = {
      ...document,
      deck: {
        ...document.deck,
        sections: [{ id: "main", name: "Main", slideIds: ["first", "second"] }],
      },
      slides: {
        first: {
          schemaVersion: 1,
          id: "first",
          kind: "content",
          layout: { type: "stack" },
          slots: {
            main: [{ id: "heading", type: "heading", level: "h2", text: "Before" }],
          },
        },
        second: {
          schemaVersion: 1,
          id: "second",
          kind: "content",
          layout: { type: "stack" },
          slots: {
            main: [{ id: "other", type: "paragraph", text: "Unrelated" }],
          },
        },
      },
    };
    await store.create("alice", crypto.randomUUID(), withSlides);
    const before = await store.inspect("alice", "sample");
    const edit = {
      presentation: { id: "sample", revision: 0 },
      requestId: crypto.randomUUID(),
      mutations: [
        {
          op: "block.set",
          slideId: "first",
          blockId: "heading",
          path: "/text",
          value: "After",
        },
      ],
    };
    expect(await store.preview("alice", edit, { kind: "agent", name: "Editor" })).toMatchObject({
      affectedSlideIds: ["first"],
      affectedObjectIds: ["heading"],
    });
    await store.apply("alice", edit, { kind: "agent", name: "Editor" });
    const accepted = await store.inspect("alice", "sample");
    expect(accepted?.document.slides.second).toEqual(before?.document.slides.second);
  });

  it("rejects missing durable prerequisites and unbounded deadlines at startup", () => {
    const configured = runtime(new MemoryFileSystem(), poolFixture());
    expect(() =>
      validatePresentationRuntime({
        ...configured,
        pool: undefined,
      } as unknown as PresentationRuntime),
    ).toThrow("Postgres");
    expect(() =>
      validatePresentationRuntime({
        ...configured,
        workflowStorage: undefined,
      } as unknown as PresentationRuntime),
    ).toThrow("workflow storage");
    expect(() =>
      validatePresentationRuntime({
        ...configured,
        topology: undefined,
      } as unknown as PresentationRuntime),
    ).toThrow("topology");
    expect(() =>
      validatePresentationRuntime({
        ...configured,
        storageConsistency: "generic-moves",
      } as unknown as PresentationRuntime),
    ).toThrow("read-after-write");
    expect(() =>
      validatePresentationRuntime({
        ...configured,
        limits: { ...limits, rendererDeadlineMs: Infinity },
      }),
    ).toThrow("positive finite");
    expect(() =>
      validatePresentationRuntime({
        ...configured,
        limits: { ...limits, stageDeadlineMs: 100_000 },
      }),
    ).toThrow("overall deadline");
    expect(() =>
      validatePresentationRuntime({
        ...configured,
        renderers: {
          ...configured.renderers,
          pdf: { available: true, browser: "unavailable" },
        },
      }),
    ).toThrow("host-managed browser");
    const volatile: PresentationVolatileConfig = {
      durability: "volatile",
      files: configured.files,
      namespace: configured.namespace,
      renderers: configured.renderers,
      limits: configured.limits,
    };
    const volatileClaimingDurability = {
      ...volatile,
      pool: configured.pool,
    } as PresentationVolatileConfig;
    expect(() => validatePresentationHostConfig(volatileClaimingDurability)).toThrow(
      "cannot claim durable coordination",
    );
    expect(() => validatePresentationRuntime(volatile as unknown as PresentationRuntime)).toThrow(
      "volatile",
    );
  });

  it("installs additive scoped metadata without SQL content bytes", async () => {
    const queries: { sql: string; params: unknown[] }[] = [];
    const pool = poolFixture(queries);
    await provisionPresentationStore(pool);
    await provisionPresentationStore(pool);
    const statements = queries.map(({ sql }) => sql);
    expect(statements.some((sql) => sql.includes("dbx_presentation_operations"))).toBe(true);
    expect(statements.some((sql) => sql.includes("PRIMARY KEY (namespace, scope"))).toBe(true);
    expect(statements.filter((sql) => sql.includes("VALUES (3) ON CONFLICT")).length).toBe(2);
    expect(statements.filter((sql) => sql.includes("VALUES (4) ON CONFLICT")).length).toBe(2);
    expect(statements.some((sql) => /\b(document|asset)_bytes\b/i.test(sql))).toBe(false);
  });

  it("recovers a committed write whose acknowledgment was lost", async () => {
    const files = new MemoryFileSystem();
    let loseAcknowledgment = false;
    const pool = poolFixture([], () => {
      if (loseAcknowledgment) {
        loseAcknowledgment = false;
        throw new Error("Commit acknowledgment lost");
      }
    });
    const store = new PresentationStore(runtime(files, pool));
    await store.create("alice", crypto.randomUUID(), document);
    const request = {
      presentation: { id: "sample", revision: 0 },
      requestId: crypto.randomUUID(),
      mutations: [{ op: "deck.set", path: "/title", value: "Updated" }],
    };
    const author = { kind: "human" as const, name: "Alice" };
    loseAcknowledgment = true;
    await expect(store.apply("alice", request, author)).rejects.toThrow("acknowledgment lost");
    expect(await store.apply("alice", request, author)).toMatchObject({
      status: "accepted",
      presentation: { id: "sample", revision: 1 },
      inverse: [{ op: "deck.set", path: "/title", value: "Sample" }],
    });
    expect((await store.inspect("alice", "sample"))?.document.deck.revision).toBe(1);
    expect(await store.collectUnreachableCandidates("alice", "sample", 0)).toBe(0);
  });

  it("keeps the prior head through interrupted writes and collects expired unreachable candidates", async () => {
    let now = new Date("2026-12-07T00:00:00.000Z");
    const files = new MemoryFileSystem();
    const beforeCommit = new PresentationStore({
      ...runtime(files, poolFixture([], undefined, "INSERT INTO dbx_presentation_revisions")),
      clock: { now: () => now },
    });
    await expect(beforeCommit.create("alice", crypto.randomUUID(), document)).rejects.toThrow(
      "Injected failure",
    );
    expect(await beforeCommit.inspect("alice", "sample")).toBeUndefined();
    expect(await beforeCommit.collectUnreachableCandidates("alice", "sample", 0)).toBe(0);
    now = new Date("2026-12-07T00:02:00.000Z");
    expect(await beforeCommit.collectUnreachableCandidates("alice", "sample", 0)).toBe(1);
    expect(await beforeCommit.inspect("alice", "sample")).toBeUndefined();

    const failingFiles = new Proxy(new MemoryFileSystem(), {
      get(target, property, receiver) {
        if (property === "writeFile") {
          return async () => {
            throw new Error("Injected byte failure");
          };
        }
        return Reflect.get(target, property, receiver);
      },
    }) as MemoryFileSystem;
    const beforeBytes = new PresentationStore({
      ...runtime(failingFiles, poolFixture()),
      clock: { now: () => now },
    });
    await expect(beforeBytes.create("alice", crypto.randomUUID(), document)).rejects.toThrow(
      "Injected byte failure",
    );
    now = new Date("2026-12-07T00:04:00.000Z");
    expect(await beforeBytes.collectUnreachableCandidates("alice", "sample", 0)).toBe(1);
    expect(await beforeBytes.inspect("alice", "sample")).toBeUndefined();
  });

  it("refuses a corrupted accepted inverse rather than returning a partial retry", async () => {
    const files = new MemoryFileSystem();
    const queries: { sql: string; params: unknown[] }[] = [];
    const store = new PresentationStore(runtime(files, poolFixture(queries)));
    await store.create("alice", crypto.randomUUID(), document);
    const request = {
      presentation: { id: "sample", revision: 0 },
      requestId: crypto.randomUUID(),
      mutations: [{ op: "deck.set", path: "/title", value: "Updated" }],
    };
    const author = { kind: "human" as const, name: "Alice" };
    await store.apply("alice", request, author);
    const insert = queries.find(
      ({ sql, params }) =>
        sql.startsWith("INSERT INTO dbx_presentation_requests") && params[3] === request.requestId,
    );
    const inversePath = insert?.params[6];
    expect(typeof inversePath).toBe("string");
    await files.writeFile(inversePath as string, "[]", { overwrite: true });
    await expect(store.apply("alice", request, author)).rejects.toThrow("integrity check failed");
  });

  it("refuses an in-memory filesystem and a failed workflow readiness check", async () => {
    const configured = runtime(new MemoryFileSystem(), poolFixture());
    await expect(initializePresentationStore(configured)).rejects.toThrow("Memory filesystems");
    const files = Object.create(configured.files) as MemoryFileSystem;
    Object.defineProperty(files, "backend", { value: "test-remote" });
    await expect(
      initializePresentationStore({
        ...configured,
        files,
        workflowStorage: {
          verifyDurable: async () => {
            throw new Error("Workflow storage unavailable");
          },
        },
      }),
    ).rejects.toThrow("Workflow storage unavailable");
  });

  it("does not accept an asset reference before its bytes can be published", async () => {
    const store = new PresentationStore(runtime(new MemoryFileSystem(), poolFixture()));
    const withAsset = {
      ...document,
      deck: {
        ...document.deck,
        assets: {
          logo: {
            id: "logo",
            role: "logo",
            alt: "Logo",
            twins: { neutral: "assets/logo.png" },
            size: [100, 100],
            scale: 1,
            source: { kind: "file" },
            inline: "native",
          },
        },
      },
    };
    await expect(store.create("alice", crypto.randomUUID(), withAsset)).rejects.toThrow("asset");
  });
});
