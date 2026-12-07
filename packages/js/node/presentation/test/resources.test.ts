import { afterEach, describe, expect, it } from "bun:test";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { LocalFileSystem } from "@dbx-tools/fs";
import { MemoryFileSystem, type FileSystem } from "@dbx-tools/shared-fs";
import { DEFAULT_PRESENTATION_LAYOUT_PACK } from "@dbx-tools/shared-presentation";
import { PresentationResourceStore } from "../src/resources.ts";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const limits = {
  maxAssetBytes: 1024 * 1024,
  maxArtifactBytes: 1024 * 1024,
  maxDocumentBytes: 1024 * 1024,
};

function remoteFixture(): FileSystem {
  const memory = new MemoryFileSystem({ root: "/remote" });
  return new Proxy(memory, {
    get(target, property, receiver) {
      if (property === "backend") return "remote-fixture";
      return Reflect.get(target, property, receiver);
    },
  }) as FileSystem;
}

async function exercise(files: FileSystem): Promise<void> {
  const store = new PresentationResourceStore(files, "host", limits);
  const asset = await store.writeAsset("alice", "logo", new TextEncoder().encode("logo-bytes"));
  expect(new TextDecoder().decode(await store.read("alice", asset))).toBe("logo-bytes");
  const brand = await store.writeBrand("alice", "brand-1", { name: "Fixture" });
  expect(JSON.parse(new TextDecoder().decode(await store.read("alice", brand))).name).toBe(
    "Fixture",
  );
  const pack = await store.writePack("alice", "pack-1", DEFAULT_PRESENTATION_LAYOUT_PACK);
  expect(JSON.parse(new TextDecoder().decode(await store.read("alice", pack))).version).toBe(1);
  const artifact = await store.writeArtifact(
    "alice",
    "artifact-1",
    new TextEncoder().encode("artifact"),
  );
  expect(new TextDecoder().decode(await store.read("alice", artifact))).toBe("artifact");
  const preview = await store.writePreview(
    "alice",
    "preview-1",
    new TextEncoder().encode("preview"),
  );
  const thumbnail = await store.writeThumbnail(
    "alice",
    "thumbnail-1",
    new TextEncoder().encode("thumbnail"),
  );
  for (const reference of [asset, artifact, preview, thumbnail]) {
    await expect(store.read("bob", reference)).rejects.toThrow();
  }
  await expect(store.writeAsset("alice", "../escape", new Uint8Array())).rejects.toThrow();
  await expect(store.writeAsset("alice", "https://host/file", new Uint8Array())).rejects.toThrow();
}

describe("presentation filesystem resources", () => {
  it("uses the same scoped API for memory, local, and remote adapters", async () => {
    const root = await mkdtemp(join(tmpdir(), "presentation-resources-"));
    roots.push(root);
    for (const files of [new MemoryFileSystem(), new LocalFileSystem({ root }), remoteFixture()]) {
      await exercise(files);
    }
  });

  it("rejects read-only and oversized resources without another storage fallback", async () => {
    const readOnly = new PresentationResourceStore(
      new MemoryFileSystem({ readOnly: true }),
      "host",
      limits,
    );
    await expect(readOnly.writeAsset("alice", "logo", new Uint8Array())).rejects.toThrow(
      "read-only",
    );
    const store = new PresentationResourceStore(new MemoryFileSystem(), "host", {
      ...limits,
      maxAssetBytes: 1,
    });
    await expect(store.writeAsset("alice", "logo", new Uint8Array(2))).rejects.toThrow(
      "size limit",
    );
  });

  it("inherits local filesystem symlink containment instead of following an escape", async () => {
    const root = await mkdtemp(join(tmpdir(), "presentation-root-"));
    const outside = await mkdtemp(join(tmpdir(), "presentation-outside-"));
    roots.push(root, outside);
    await symlink(outside, join(root, "presentations"));
    const store = new PresentationResourceStore(new LocalFileSystem({ root }), "host", limits);
    await expect(store.writeAsset("alice", "logo", new Uint8Array([1]))).rejects.toThrow();
  });

  it("publishes only complete path-free artifacts and retains their durable reference", async () => {
    const files = new MemoryFileSystem();
    const store = new PresentationResourceStore(files, "host", limits);
    const reference = await store.writeArtifact(
      "alice",
      "artifact-stable",
      new TextEncoder().encode("complete"),
    );
    expect(reference).toEqual({
      id: "artifact-stable",
      kind: "artifact",
      sha256: expect.stringMatching(/^[0-9a-f]{64}$/),
      size: 8,
    });
    expect(reference).not.toHaveProperty("path");
    expect(reference).not.toHaveProperty("url");
    expect(new TextDecoder().decode(await store.read("alice", reference))).toBe("complete");

    const corrupting = new Proxy(new MemoryFileSystem(), {
      get(target, property, receiver) {
        if (property === "writeFile") {
          return async (path: string) =>
            target.writeFile(path, new TextEncoder().encode("partial"), { overwrite: false });
        }
        return Reflect.get(target, property, receiver);
      },
    }) as MemoryFileSystem;
    await expect(
      new PresentationResourceStore(corrupting, "host", limits).writeArtifact(
        "alice",
        "artifact-partial",
        new TextEncoder().encode("complete"),
      ),
    ).rejects.toThrow("integrity");
  });
});
