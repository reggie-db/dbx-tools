import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import {
  orderPanes,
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

  void it("orders AI Decide, OpenAI, Anthropic, other models, then Genie", () => {
    const models = [
      { name: "opus", family: "claude-opus" },
      { name: "llama", family: "llama" },
      { name: "auto", family: "ai-decide" },
      { name: "sol", family: "gpt-sol" },
      { name: "gpt", family: "gpt" },
    ];
    const panes = ["genie", "llama", "opus", "sol", "auto", "gpt"].map((name) =>
      PaneDescriptorSchema.parse({
        id: name,
        threadId: name,
        title: name,
        ...(name === "genie" ? { kind: "genie" } : { kind: "mastra", initialModel: name }),
      }),
    );
    assert.deepEqual(
      orderPanes(panes, models).map(({ id }) => id),
      ["auto", "sol", "gpt", "opus", "llama", "genie"],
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
