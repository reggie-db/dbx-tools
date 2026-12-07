import { describe, expect, it } from "bun:test";
import type {
  PresentationArtifactManifest,
  PresentationMutation,
  PresentationMutationResult,
  PresentationRevision,
} from "@dbx-tools/shared-presentation";
import {
  PresentationEditorController,
  createPresentationEditorSession,
  presentationReferenceFromToolOutput,
  type PresentationEditorClient,
} from "../src/editor.tsx";

describe("presentation editor instance isolation", () => {
  it("creates fresh identities for more than eight mounts regardless of copied storage", () => {
    const copiedStorage = { presentationInstanceId: "copied-tab-token" };
    const sessions = Array.from({ length: 12 }, () => createPresentationEditorSession("sample", 0));
    expect(new Set(sessions.map((session) => session.instanceId)).size).toBe(12);
    expect(
      sessions.every((session) => session.instanceId !== copiedStorage.presentationInstanceId),
    ).toBe(true);
  });

  it("keeps pending requests and history scoped to one mount", () => {
    const first = createPresentationEditorSession("sample", 0);
    const second = createPresentationEditorSession("sample", 0);
    const edit = first.enqueue(0, [{ op: "deck.set", path: "/title", value: "First" }]);
    expect(first.pending).toHaveLength(1);
    expect(second.pending).toHaveLength(0);
    expect(edit.requestId).not.toBe(first.instanceId);
    first.acknowledge(edit.requestId, 1);
    expect(first.baseRevision).toBe(1);
    expect(first.undoRequestIds).toEqual([edit.requestId]);
    expect(second.baseRevision).toBe(0);
  });

  it("reuses identity only within the same live mount and disposal cannot retire another", () => {
    const first = createPresentationEditorSession("first", 2);
    const second = createPresentationEditorSession("second", 7);
    expect(first.reconnect()).toBe(first.instanceId);
    first.dispose();
    expect(first.disposed).toBe(true);
    expect(second.disposed).toBe(false);
    expect(second.reconnect()).toBe(second.instanceId);
    expect(() => first.enqueue(2, [])).toThrow("disposed");
  });
});

function deferred<T>(): {
  promise: Promise<T>;
  resolve(value: T): void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function revision(id: string, value: number, title = "Sample"): PresentationRevision {
  return {
    presentation: { id, revision: value },
    document: {
      deck: {
        schemaVersion: 1,
        id,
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

describe("presentation editor requests", () => {
  it("reopens a historical tool reference by loading the current authorized revision", async () => {
    let applyCalls = 0;
    const reference = presentationReferenceFromToolOutput({
      mode: "edit",
      revision: revision("sample", 2, "Historical"),
    });
    expect(reference).toEqual({ id: "sample", revision: 2 });
    const controller = new PresentationEditorController(reference!.id, reference!.revision, {
      inspect: async () => revision("sample", 5, "Current"),
      apply: async () => {
        applyCalls += 1;
        return { status: "conflict", presentation: { id: "sample", revision: 5 } };
      },
      resolveArtifact: async () => undefined,
    });
    expect((await controller.load())?.presentation.revision).toBe(5);
    expect(applyCalls).toBe(0);
  });

  it("preserves unsaved work on conflict and refreshes the current head", async () => {
    let current = revision("sample", 0);
    const client: PresentationEditorClient = {
      inspect: async () => current,
      apply: async () => {
        current = revision("sample", 1, "Other editor");
        return { status: "conflict", presentation: current.presentation };
      },
      resolveArtifact: async () => undefined,
    };
    const controller = new PresentationEditorController("sample", 0, client);
    await controller.load();
    const result = await controller.save([
      { op: "deck.set", path: "/title", value: "My unsaved title" },
    ]);
    expect(result.status).toBe("conflict");
    expect(controller.conflict).toEqual({ id: "sample", revision: 1 });
    expect(controller.session.pending).toHaveLength(1);
    expect(controller.revision?.document.deck.title).toBe("Other editor");
  });

  it("ignores a delayed load after a newer refresh or disposal", async () => {
    const first = deferred<PresentationRevision | undefined>();
    let calls = 0;
    const client: PresentationEditorClient = {
      inspect: async () => {
        calls += 1;
        return calls === 1 ? first.promise : revision("sample", 2, "Current");
      },
      apply: async () => ({ status: "conflict", presentation: { id: "sample", revision: 2 } }),
      resolveArtifact: async () => undefined,
    };
    const controller = new PresentationEditorController("sample", 0, client);
    const stale = controller.load();
    await controller.refreshOnFocus();
    first.resolve(revision("sample", 1, "Stale"));
    await stale;
    expect(controller.revision?.presentation.revision).toBe(2);
    controller.dispose();
    expect(controller.session.disposed).toBe(true);
  });

  it("supports more than eight independent request clients without rooms", async () => {
    const calls: string[] = [];
    const artifact = {
      id: "d7dc361a-927c-4992-9afe-492303b84bcc",
      presentation: { id: "sample", revision: 0 },
      format: "native",
      filename: "sample.zip",
      mediaType: "application/zip",
      size: 1,
      sha256: "a".repeat(64),
      findings: [],
    } satisfies PresentationArtifactManifest;
    const controllers = Array.from({ length: 10 }, (_, index) => {
      const id = `deck-${index}`;
      const client: PresentationEditorClient = {
        inspect: async () => {
          calls.push(`inspect:${id}`);
          return revision(id, 0);
        },
        apply: async (input: PresentationMutation): Promise<PresentationMutationResult> => {
          calls.push(`apply:${input.presentation.id}`);
          return {
            status: "accepted",
            presentation: { id, revision: 1 },
            inverse: [{ op: "deck.set", path: "/title", value: "Sample" }],
          };
        },
        resolveArtifact: async () => {
          calls.push(`artifact:${id}`);
          return artifact;
        },
      };
      return new PresentationEditorController(id, 0, client);
    });
    await Promise.all(controllers.map((controller) => controller.load()));
    await Promise.all(
      controllers.map((controller) =>
        controller.save([{ op: "deck.set", path: "/title", value: "Updated" }]),
      ),
    );
    await Promise.all(controllers.map((controller) => controller.resolveArtifact(artifact.id)));
    expect(calls.filter((call) => call.startsWith("inspect:")).length).toBe(20);
    expect(calls.filter((call) => call.startsWith("apply:")).length).toBe(10);
    expect(calls.filter((call) => call.startsWith("artifact:")).length).toBe(10);
  });
});
