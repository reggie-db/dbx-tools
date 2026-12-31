import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import {
  PaneDescriptorSchema,
  PANES_STORAGE_KEY,
  readStoredPanes,
  storePanes,
} from "./model-panes.ts";

void describe("Model comparison pane persistence", () => {
  void it("keeps the pane descriptor schema strict and versionable", () => {
    assert.equal(
      PaneDescriptorSchema.safeParse({
        id: "pane",
        threadId: "thread",
        kind: "mastra",
        title: "Model comparison",
        initialModel: "ai-decide-economy",
      }).success,
      true,
    );
    assert.equal(
      PaneDescriptorSchema.safeParse({
        id: "pane",
        threadId: "thread",
        kind: "mastra",
        title: "Model comparison",
        extra: true,
      }).success,
      false,
    );
  });

  void it("migrates legacy panes and restores the filesystem record", async () => {
    const filesystem = new MemoryFileSystem();
    const values = new Map([
      [
        PANES_STORAGE_KEY,
        JSON.stringify({
          version: 1,
          panes: [{ id: "pane", threadId: "thread", kind: "mastra", title: "Model comparison" }],
        }),
      ],
    ]);
    const legacyStorage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    };

    const scoped = `${PANES_STORAGE_KEY}:alice`;
    assert.equal(await readStoredPanes(undefined, filesystem, legacyStorage), undefined);
    assert.equal(await readStoredPanes(scoped, filesystem, legacyStorage), undefined);
    await storePanes(scoped, [], filesystem);
    assert.deepEqual(await readStoredPanes(scoped, filesystem, legacyStorage), []);
    assert.deepEqual(await readStoredPanes(PANES_STORAGE_KEY, filesystem, legacyStorage), [
      { id: "pane", threadId: "thread", kind: "mastra", title: "Model comparison" },
    ]);
    assert.equal(values.has(PANES_STORAGE_KEY), false);
    assert.deepEqual(await readStoredPanes(PANES_STORAGE_KEY, filesystem, legacyStorage), [
      { id: "pane", threadId: "thread", kind: "mastra", title: "Model comparison" },
    ]);

    await storePanes(PANES_STORAGE_KEY, [], filesystem);
    assert.deepEqual(await readStoredPanes(PANES_STORAGE_KEY, filesystem, legacyStorage), []);
  });
});
