import { describe, expect, it } from "bun:test";
import { randomUUID } from "node:crypto";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import { Pool } from "pg";
import { PresentationStore, provisionPresentationStore } from "../src/store.ts";

const limits = {
  maxDocumentBytes: 1024 * 1024,
  maxAssetBytes: 1024 * 1024,
  maxArtifactBytes: 1024 * 1024,
  maxConcurrentExports: 2,
  overallDeadlineMs: 60_000,
  stageDeadlineMs: 30_000,
  rendererDeadlineMs: 30_000,
  statusRequestDeadlineMs: 5_000,
};

const databaseUrl = process.env.PRESENTATION_TEST_DATABASE_URL;
const postgresIt = databaseUrl ? it : it.skip;

describe("presentation publication across Postgres connections", () => {
  postgresIt("accepts one conflicting base and recovers the original retry", async () => {
    const pool = new Pool({ connectionString: databaseUrl, max: 4 });
    try {
      const files = new MemoryFileSystem();
      const namespace = randomUUID();
      await provisionPresentationStore(pool);
      const runtime = {
        durability: "durable" as const,
        files,
        pool,
        namespace,
        topology: "shared-multi-host" as const,
        storageConsistency: "complete-read-after-write" as const,
        workflowStorage: { verifyDurable: async () => {} },
        renderers: {
          native: true as const,
          html: true as const,
          pptx: true,
          pdf: { available: false, browser: "unavailable" as const },
        },
        limits,
      };
      const first = new PresentationStore(runtime);
      const second = new PresentationStore(runtime);
      const id = randomUUID();
      const scope = randomUUID();
      const document = {
        deck: {
          schemaVersion: 1,
          id,
          title: "Before",
          theme: "simple",
          sections: [],
          assets: {},
          revision: 0,
          createdAt: "2026-12-07T00:00:00.000Z",
          updatedAt: "2026-12-07T00:00:00.000Z",
        },
        slides: {},
      };
      expect(await first.create(scope, randomUUID(), document)).toEqual({
        status: "accepted",
        presentation: { id, revision: 0 },
      });
      const firstEdit = {
        presentation: { id, revision: 0 },
        requestId: randomUUID(),
        mutations: [{ op: "deck.set", path: "/title", value: "First" }],
      };
      const secondEdit = {
        presentation: { id, revision: 0 },
        requestId: randomUUID(),
        mutations: [{ op: "deck.set", path: "/title", value: "Second" }],
      };
      const author = { kind: "human" as const, name: "Editor" };
      const [firstResult, secondResult] = await Promise.all([
        first.apply(scope, firstEdit, author),
        second.apply(scope, secondEdit, author),
      ]);
      expect([firstResult.status, secondResult.status].sort()).toEqual(["accepted", "conflict"]);
      const acceptedEdit = firstResult.status === "accepted" ? firstEdit : secondEdit;
      expect(await second.apply(scope, acceptedEdit, author)).toMatchObject({
        status: "accepted",
        presentation: { id, revision: 1 },
      });
      await expect(
        second.apply(
          scope,
          { ...acceptedEdit, mutations: [{ op: "deck.set", path: "/title", value: "Changed" }] },
          author,
        ),
      ).rejects.toThrow("reused");
      expect((await first.inspect(scope, id))?.document.deck.title).toBe(
        firstResult.status === "accepted" ? "First" : "Second",
      );
      expect(await second.inspect(randomUUID(), id)).toBeUndefined();
    } finally {
      await pool.end();
    }
  });
});
