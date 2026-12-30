import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

import { bunExecutable } from "../src/bin.ts";
import { withFileLock } from "../src/file-lock.ts";

const TIMED_OUT = { name: "LockTimeoutError" };
const run = promisify(execFile);

describe("withFileLock", () => {
  let lockDirectory: string;

  beforeEach(async () => {
    lockDirectory = await mkdtemp(join(tmpdir(), "dbx-file-lock-"));
  });

  afterEach(async () => {
    await rm(lockDirectory, { recursive: true, force: true });
  });

  it("returns the callback result and releases after success and failure", async () => {
    const options = { lockDirectory, timeout: 0 };
    assert.equal(await withFileLock("solo", async () => 7, options), 7);
    await assert.rejects(
      withFileLock(
        "solo",
        () => {
          throw new Error("callback failed");
        },
        options,
      ),
      /callback failed/,
    );
    assert.equal(await withFileLock("solo", () => "again", options), "again");
  });

  it("accepts every key on Node, where some hashed names start with a hyphen", async () => {
    // Node runs the published JavaScript, not the TypeScript source.
    const source = join(lockDirectory, "probe.ts");
    const bundle = join(lockDirectory, "probe.mjs");
    writeFileSync(
      source,
      `
        import { withFileLock } from ${JSON.stringify(join(import.meta.dirname, "../src/file-lock.ts"))};
        for (let i = 0; i < 300; i += 1) {
          await withFileLock(["probe", i], () => undefined, {
            lockDirectory: ${JSON.stringify(lockDirectory)},
          });
        }
      `,
    );
    await run(bunExecutable(), ["build", source, "--target=node", `--outfile=${bundle}`]);
    await run("node", [bundle]);
  });

  it("serializes callers in one process", async () => {
    const order: string[] = [];
    const run = (name: string) =>
      withFileLock(
        ["shared", { id: 1 }],
        async () => {
          order.push(`${name}:start`);
          await new Promise((resolve) => setTimeout(resolve, 20));
          order.push(`${name}:end`);
        },
        { lockDirectory },
      );
    await Promise.all([run("a"), run("b")]);
    assert.match(order.join(","), /^(a:start,a:end,b:start,b:end|b:start,b:end,a:start,a:end)$/);
  });

  for (const runtime of ["bun", "node"]) {
    it(`excludes a ${runtime} process started from another directory`, async () => {
      const module = pathToFileURL(join(import.meta.dirname, "../src/file-lock.ts")).href;
      const holder = spawn(
        runtime,
        [
          "--input-type=module",
          "-e",
          `import { withFileLock } from ${JSON.stringify(module)};
           await withFileLock("cross-process", async () => {
             process.stdout.write("locked");
             await new Promise((resolve) => process.stdin.once("data", resolve));
           }, { lockDirectory: ${JSON.stringify(lockDirectory)}, timeout: 0 });
           process.exit(0);`,
        ].slice(runtime === "bun" ? 1 : 0),
        { cwd: tmpdir(), stdio: ["pipe", "pipe", "inherit"] },
      );
      const exited = new Promise<number | null>((resolve) => holder.once("exit", resolve));
      try {
        await new Promise<void>((resolve, reject) => {
          holder.stdout.once("data", () => resolve());
          holder.once("error", reject);
          holder.once("exit", (code) => reject(new Error(`holder exited ${code}`)));
        });
        await assert.rejects(
          withFileLock("cross-process", () => undefined, { lockDirectory, timeout: 0 }),
          TIMED_OUT,
        );
        const waiting = withFileLock("cross-process", () => "acquired", { lockDirectory });
        holder.stdin.write("release\n");
        assert.equal(await waiting, "acquired");
        assert.equal(await exited, 0);
      } finally {
        holder.kill();
      }
    });
  }
});
