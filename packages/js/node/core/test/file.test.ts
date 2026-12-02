import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join, parse, resolve } from "node:path";
import { describe, it } from "node:test";

import { file } from "../index.ts";

describe("relativePathWithin", () => {
  const root = resolve("boundary");

  it("returns an empty path for the boundary itself", () => {
    assert.equal(file.relativePathWithin(root, root), "");
    assert.equal(file.relativePathWithin(root, join(root, "child", "..")), "");
  });

  it("returns normalized host-relative descendants", () => {
    assert.equal(file.relativePathWithin(root, join(root, "child", "file")), join("child", "file"));
    assert.equal(file.relativePathWithin(root, join(root, "child", "..", "file")), "file");
    assert.equal(file.relativePathWithin("boundary", join("boundary", "child")), "child");
  });

  it("accepts names beginning with two dots", () => {
    assert.equal(
      file.relativePathWithin(root, join(root, "..cache", "file")),
      join("..cache", "file"),
    );
    assert.equal(file.relativePathWithin(root, join(root, "...")), "...");
  });

  it("rejects the parent, siblings, and sibling prefixes", () => {
    assert.equal(file.relativePathWithin(root, resolve(root, "..")), undefined);
    assert.equal(file.relativePathWithin(root, resolve(root, "..", "sibling")), undefined);
    assert.equal(file.relativePathWithin(root, `${root}-sibling`), undefined);
    assert.equal(
      file.relativePathWithin(root, resolve(root, "child", "..", "..", "outside")),
      undefined,
    );
  });

  it("handles a filesystem root without adding an extra separator", () => {
    const filesystemRoot = parse(root).root;
    assert.equal(file.relativePathWithin(filesystemRoot, filesystemRoot), "");
    assert.equal(file.relativePathWithin(filesystemRoot, join(filesystemRoot, "child")), "child");
  });

  it("rejects different Windows drives", { skip: process.platform !== "win32" }, () => {
    assert.equal(file.relativePathWithin("C:\\boundary", "D:\\boundary\\child"), undefined);
  });
});

describe("cachedRecord", () => {
  it("caches parsed records, including empty records", () => {
    let calls = 0;
    const key = `test:${crypto.randomUUID()}`;
    const first = file.cachedRecord(key, () => {
      calls += 1;
      return {};
    });
    const second = file.cachedRecord(key, () => {
      calls += 1;
      return { changed: true };
    });
    assert.deepEqual(first, {});
    assert.equal(second, first);
    assert.equal(calls, 1);
  });

  it("caches an undefined result", () => {
    let calls = 0;
    const key = `test:${crypto.randomUUID()}`;
    assert.equal(
      file.cachedRecord(key, () => {
        calls += 1;
        return undefined;
      }),
      undefined,
    );
    assert.equal(
      file.cachedRecord(key, () => {
        calls += 1;
        return { found: true };
      }),
      undefined,
    );
    assert.equal(calls, 1);
  });
});

describe("JSON files", () => {
  it("reads and writes formatted JSON synchronously", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-json-sync-"));
    try {
      const path = join(root, "nested", "value.json");
      file.writeJsonFileSync(path, { value: 1 }, { createDirectory: true });
      assert.equal(readFileSync(path, "utf8"), '{\n  "value": 1\n}\n');
      assert.deepEqual(file.readJsonFileSync(path), { value: 1 });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("writes atomically with the requested mode", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-json-async-"));
    try {
      const path = join(root, "nested", "value.json");
      await file.writeJsonFile(path, ["value"], {
        atomic: true,
        createDirectory: true,
        mode: 0o600,
      });
      assert.deepEqual(await file.readJsonFile(path), ["value"]);
      assert.equal(await readFile(path, "utf8"), '[\n  "value"\n]\n');
      if (process.platform !== "win32") assert.equal(statSync(path).mode & 0o777, 0o600);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("rejects values JSON cannot serialize", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-json-invalid-"));
    try {
      assert.throws(() => file.writeJsonFileSync(join(root, "value.json"), undefined), TypeError);
      await assert.rejects(file.writeJsonFile(join(root, "value.json"), undefined), TypeError);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("temporary directories", () => {
  it("creates unique async and synchronous directories with the requested prefix", async () => {
    const asyncDirectory = await file.temporaryDirectory("dbx-tools-async-");
    const syncDirectory = file.temporaryDirectorySync("dbx-tools-sync-");
    try {
      assert.match(basename(asyncDirectory), /^dbx-tools-async-/);
      assert.match(basename(syncDirectory), /^dbx-tools-sync-/);
      assert.notEqual(asyncDirectory, syncDirectory);
    } finally {
      await Promise.all([
        rm(asyncDirectory, { recursive: true, force: true }),
        rm(syncDirectory, { recursive: true, force: true }),
      ]);
    }
  });
});
