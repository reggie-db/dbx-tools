import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, describe, it, mock } from "node:test";
import type { FSWatcher } from "chokidar";
import { findFiles, findFilesSync } from "../src/find.ts";
import { GitIgnore } from "../src/git-ignore.ts";
import { watchFiles } from "../src/watch.ts";

const roots: string[] = [];

async function fixture(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "dbx-git-ignore-"));
  roots.push(root);
  return root;
}

function addedFile(watcher: FSWatcher, name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      watcher.off("add", onAdd);
      watcher.off("error", onError);
    };
    const onAdd = (path: string) => {
      if (basename(path) !== name) return;
      cleanup();
      resolve();
    };
    const onError = (error: unknown) => {
      cleanup();
      reject(error);
    };
    watcher.on("add", onAdd);
    watcher.on("error", onError);
  });
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe("GitIgnore", () => {
  it("updates root and nested Git-compatible rules in memory", async () => {
    const root = await fixture();
    const matcher = new GitIgnore(root);
    const ignoredSourcePath = matcher.matcher.and((path) => path.startsWith("src/"));
    matcher.set(".gitignore", "*.tmp\nbuild/\n");
    matcher.set("src/example/.gitignore", "!keep.tmp\n");

    assert.equal(matcher.ignores("drop.tmp"), true);
    assert.equal(matcher.ignores("src/example/drop.tmp"), true);
    assert.equal(ignoredSourcePath("src/example/drop.tmp"), true);
    assert.equal(ignoredSourcePath("drop.tmp"), false);
    assert.equal(matcher.ignores("src/example/keep.tmp"), false);
    assert.equal(matcher.ignores("build/output.js"), true);
    assert.equal(matcher.get(".gitignore"), "*.tmp\nbuild/\n");
    assert.deepEqual(matcher.positivePatterns(".gitignore"), ["*.tmp", "build/"]);

    matcher.set("src/example/.gitignore", "*.ts\n");
    assert.equal(matcher.ignores("src/example/keep.tmp"), true);
    assert.equal(matcher.ignores("src/example/file.ts"), true);

    assert.equal(matcher.delete("src/example/.gitignore"), true);
    assert.equal(matcher.ignores("src/example/file.ts"), false);
  });

  it("does not let nested rules reinclude files beneath an ignored parent", async () => {
    const root = await fixture();
    const matcher = new GitIgnore(root);
    matcher.set(".gitignore", "src/example/\n");
    matcher.set("src/example/.gitignore", "!keep.ts\n");

    assert.equal(matcher.ignores("src/example/keep.ts"), true);
  });

  it("accepts two-dot names but rejects parent and sibling paths", async () => {
    const root = await fixture();
    const matcher = new GitIgnore(root);
    matcher.set("..name/.gitignore", "*.tmp\n");

    assert.equal(matcher.get(join(root, "..name/.gitignore")), "*.tmp\n");
    assert.equal(matcher.ignores("..name/drop.tmp"), true);
    assert.equal(matcher.ignores(join(root, "..name/drop.tmp")), true);
    assert.equal(matcher.ignores("..name/keep.ts"), false);
    assert.equal(matcher.ignores(root), false);
    assert.equal(matcher.ignores("../drop.tmp"), false);
    assert.equal(matcher.ignores(`${root}-sibling/drop.tmp`), false);
    assert.throws(() => matcher.set("../.gitignore", "*.tmp"), TypeError);
    assert.throws(() => matcher.set(`${root}-sibling/.gitignore`, "*.tmp"), TypeError);
    assert.equal(matcher.delete("..name/.gitignore"), true);
  });

  it("lists only positive patterns from retained rules", async () => {
    const root = await fixture();
    const matcher = new GitIgnore(root);
    matcher.set(".gitignore", "\n# generated\n*.tmp\n!keep.tmp\n build/ \n");

    assert.deepEqual(matcher.positivePatterns(".gitignore"), ["*.tmp", "build/"]);
    assert.deepEqual(matcher.positivePatterns("missing/.gitignore"), []);
  });

  it("loads nested rules for asynchronous and synchronous scans", async () => {
    const root = await fixture();
    await mkdir(join(root, "src/example"), { recursive: true });
    await mkdir(join(root, "src/generated"), { recursive: true });
    await writeFile(join(root, ".gitignore"), "*.secret\nsrc/generated/\n");
    await writeFile(join(root, "src/example/.gitignore"), "*.tmp\n!keep.tmp\n");
    await writeFile(join(root, "keep.ts"), "");
    await writeFile(join(root, "ignored.secret"), "");
    await writeFile(join(root, "src/generated/code.ts"), "");
    await writeFile(join(root, "src/example/drop.tmp"), "");
    await writeFile(join(root, "src/example/keep.tmp"), "");

    const options = {
      cwd: root,
      nodir: true,
      ignoreOptions: { git: true, lock: false as const, test: false },
    };
    const asynchronous: string[] = [];
    for await (const path of findFiles("**/*", options)) asynchronous.push(path);
    const synchronous = [...findFilesSync("**/*", options)];

    assert.deepEqual(asynchronous.sort(), ["keep.ts", "src/example/keep.tmp"]);
    assert.deepEqual(synchronous.sort(), asynchronous);
  });

  it("updates watcher rules when .gitignore is changed and removed", async () => {
    const root = await fixture();
    await writeFile(join(root, ".gitignore"), "");
    const controlRemoved = Promise.withResolvers<void>();
    const remove = GitIgnore.prototype.delete;
    const deleteMock = mock.method(
      GitIgnore.prototype,
      "delete",
      function (this: GitIgnore, path: string) {
        const deleted = remove.call(this, path);
        if (this.root === root && deleted) controlRemoved.resolve();
        return deleted;
      },
    );
    const added = new Set<string>();
    const watcher = await watchFiles(root, {
      cwd: root,
      ignoreInitial: true,
      ignoreOptions: { git: true, lock: false, test: false },
    });
    watcher.on("add", (path) => added.add(basename(path)));
    try {
      await once(watcher, "ready");
      const visibleAdded = addedFile(watcher, "visible.ts");
      await writeFile(join(root, ".gitignore"), "*.secret\n");
      await writeFile(join(root, "hidden.secret"), "");
      await writeFile(join(root, "visible.ts"), "");
      await visibleAdded;
      assert.equal(added.has("hidden.secret"), false);

      const restoredAdded = addedFile(watcher, "restored.secret");
      await rm(join(root, ".gitignore"));
      await controlRemoved.promise;
      await writeFile(join(root, "restored.secret"), "");
      await restoredAdded;
    } finally {
      await watcher.close();
      deleteMock.mock.restore();
    }
  });
});
