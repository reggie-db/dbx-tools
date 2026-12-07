import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import { FileExistsError, FileNotFoundError, WorkspaceReadOnlyError } from "@mastra/core/workspace";
import { context, trace } from "@opentelemetry/api";
import { InMemorySpanExporter, SimpleSpanProcessor } from "@opentelemetry/sdk-trace-base";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";

import { filesystems, MountedCompositeFilesystem, scratchFilesystem } from "../src/filesystems.ts";

describe("filesystems()", () => {
  const exporter = new InMemorySpanExporter();
  let provider: NodeTracerProvider;

  before(() => {
    provider = new NodeTracerProvider({
      spanProcessors: [new SimpleSpanProcessor(exporter)],
    });
    provider.register();
  });

  beforeEach(() => {
    exporter.reset();
  });

  after(async () => {
    await provider.shutdown();
    trace.disable();
    context.disable();
  });

  it("wraps a shared-fs FileSystem as a Mastra filesystem", async () => {
    const memory = new MemoryFileSystem({ root: "/workspace" });
    const mount = filesystems(memory, { id: "test-fs" });

    assert.equal(mount.id, "test-fs");
    assert.equal(mount.provider, "memory");
    assert.equal(mount.basePath, "/workspace");
    assert.equal(mount.readOnly, false);

    await mount._init();
    await mount.writeFile("/notes/hello.txt", "hi");
    assert.equal(await mount.readFile("/notes/hello.txt", { encoding: "utf8" }), "hi");

    const binary = await mount.readFile("/notes/hello.txt");
    assert.ok(Buffer.isBuffer(binary));
    assert.equal(binary.toString("utf8"), "hi");
    assert.equal(await mount.readFile("/notes/hello.txt", { encoding: "base64" }), "aGk=");
    assert.equal(await mount.readFile("/notes/hello.txt", { encoding: "hex" }), "6869");

    assert.equal(await mount.exists("/notes/hello.txt"), true);
    assert.equal((await mount.stat("/notes/hello.txt")).type, "file");
    assert.deepEqual(
      (await mount.readdir("/notes")).map((entry) => entry.name),
      ["hello.txt"],
    );

    await mount.appendFile("/notes/hello.txt", "!");
    assert.equal(await mount.readFile("/notes/hello.txt", { encoding: "utf8" }), "hi!");

    await mount.copyFile("/notes/hello.txt", "/notes/copy.txt");
    await mount.moveFile("/notes/copy.txt", "/notes/moved.txt");
    assert.equal(await mount.exists("/notes/copy.txt"), false);
    assert.equal(await mount.readFile("/notes/moved.txt", { encoding: "utf8" }), "hi!");

    await mount.deleteFile("/notes/moved.txt");
    assert.equal(await mount.exists("/notes/moved.txt"), false);

    await mount._destroy();
  });

  it("maps shared-fs errors onto Mastra filesystem errors", async () => {
    const mount = filesystems(new MemoryFileSystem());
    await mount._init();

    await assert.rejects(() => mount.readFile("/missing.txt"), FileNotFoundError);

    await mount.writeFile("/once.txt", "a", { overwrite: false });
    await assert.rejects(
      () => mount.writeFile("/once.txt", "b", { overwrite: false }),
      FileExistsError,
    );
  });

  it("honors readOnly mounts", async () => {
    const memory = new MemoryFileSystem();
    await memory.init();
    await memory.writeFile("seed.txt", "seed");

    const mount = filesystems(memory, { readOnly: true });
    await mount._init();

    assert.equal(await mount.readFile("/seed.txt", { encoding: "utf8" }), "seed");
    await assert.rejects(() => mount.writeFile("/nope.txt", "x"), WorkspaceReadOnlyError);
  });

  it("traces every adapter filesystem operation", async () => {
    const mount = filesystems(new MemoryFileSystem({ root: "/workspace" }), { id: "traced" });
    await mount._init();
    await mount.mkdir("/notes", { recursive: true });
    await mount.writeFile("/notes/hello.txt", "hi");
    await mount.readFile("/notes/hello.txt", { encoding: "utf8" });
    await mount.appendFile("/notes/hello.txt", "!");
    await mount.exists("/notes/hello.txt");
    await mount.stat("/notes/hello.txt");
    await mount.readdir("/notes");
    await mount.copyFile("/notes/hello.txt", "/notes/copy.txt");
    await mount.moveFile("/notes/copy.txt", "/notes/moved.txt");
    await mount.deleteFile("/notes/moved.txt");
    await mount.rmdir("/notes", { recursive: true });
    await mount._destroy();

    const spans = exporter.getFinishedSpans();
    const expected = [
      "init",
      "mkdir",
      "writeFile",
      "readFile",
      "appendFile",
      "exists",
      "stat",
      "readdir",
      "copyFile",
      "moveFile",
      "deleteFile",
      "rmdir",
      "destroy",
    ];
    assert.deepEqual(
      spans.map(({ name }) => name),
      expected.map((operation) => `mastra.filesystem.${operation}`),
    );
    for (const [index, operation] of expected.entries()) {
      const attributes = spans[index]?.attributes;
      assert.equal(attributes?.["appkit.mastra.filesystem.operation"], operation);
      assert.equal(attributes?.["appkit.mastra.filesystem.id"], "traced");
      assert.equal(attributes?.["appkit.mastra.filesystem.provider"], "memory");
      assert.equal(attributes?.["appkit.mastra.filesystem.layer"], "adapter");
    }
    const copy = spans.find(({ name }) => name === "mastra.filesystem.copyFile");
    assert.equal(copy?.attributes["appkit.mastra.filesystem.source_path"], "/notes/hello.txt");
    assert.equal(copy?.attributes["appkit.mastra.filesystem.destination_path"], "/notes/copy.txt");
  });

  it("scratchFilesystem is a fresh writable tmpFS mount", async () => {
    const a = scratchFilesystem();
    const b = scratchFilesystem();
    assert.notEqual(a.basePath, b.basePath);
    assert.match(a.basePath, /mastra-/);

    await a._init();
    await a.writeFile("/note.txt", "hi");
    assert.equal(await a.readFile("/note.txt", { encoding: "utf8" }), "hi");
    await a._destroy();
  });

  it("treats the virtual-root gitignore probe as absent", async () => {
    const app = filesystems(new MemoryFileSystem({ root: "/app" }));
    const global = filesystems(new MemoryFileSystem({ root: "/global" }));
    const composite = new MountedCompositeFilesystem({
      mounts: {
        "/personal-skills": app,
        "/shared-skills": global,
      },
    });
    await composite.init();

    assert.equal(await composite.readFile(".gitignore", { encoding: "utf8" }), "");
    assert.deepEqual((await composite.readdir("/")).map(({ name }) => name).sort(), [
      "personal-skills",
      "shared-skills",
    ]);
    await composite.writeFile("/personal-skills/note.txt", "saved");
    assert.equal(await app.readFile("note.txt", { encoding: "utf8" }), "saved");
    await assert.rejects(() => composite.readFile("/not-mounted.txt"), /No mount for path/);
    await composite.destroy();
  });
});
