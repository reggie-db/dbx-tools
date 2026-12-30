import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { afterEach, describe, it } from "node:test";
import type { ChildProcessResult } from "@dbx-tools/core";
import {
  localPublishTaskPath,
  publishLocalRelease,
  resolveLocalRegistry,
} from "../tasks/local-publish.ts";

const fixtures: string[] = [];
afterEach(() => {
  for (const root of fixtures.splice(0)) rmSync(root, { recursive: true, force: true });
});

function child() {
  let finish!: () => void;
  let reject!: (error: Error) => void;
  const done = new Promise<void>((resolve, fail) => {
    finish = resolve;
    reject = fail;
  });
  let stopped = false;
  const handle = Object.assign(done, {
    exitCode: null as number | null,
    signalCode: null,
    shutdown: async () => {
      stopped = true;
      reject(new Error("terminated"));
    },
  });
  return {
    handle: handle as unknown as ChildProcessResult,
    succeed() {
      handle.exitCode = 0;
      finish();
    },
    fail() {
      handle.exitCode = 1;
      reject(new Error("command failed"));
    },
    stopped: () => stopped,
  };
}

function attempt(disabled?: "npm" | "python", reuseCompile?: boolean) {
  const root = mkdtempSync(join(tmpdir(), "local-release-"));
  fixtures.push(root);
  const jobs = [child(), child(), child(), child()];
  const calls: (readonly string[])[] = [];
  const artifacts: string[] = [];
  let uploaded!: () => void;
  const upload = new Promise<void>((resolve) => {
    uploaded = resolve;
  });
  const selected = disabled ? 1 : 2;
  let checks = 0;
  const options = {
    root,
    head: "abc",
    version: "1.2.3",
    pythonRoot: "python",
    localRegistry: disabled === "npm" ? "false" : "http://127.0.0.1:4873/",
    localPypi: disabled === "python" ? "false" : "http://127.0.0.1:3141/user/dev/",
    ...(reuseCompile === undefined ? {} : { reuseCompile }),
  };
  const spawn: NonNullable<Parameters<typeof publishLocalRelease>[1]> = (cwd, command, args) => {
    assert.equal(cwd, root);
    const index = calls.push([command, ...args]) - 1;
    if (index < selected) {
      assert.ok(args.includes("--output"));
      assert.ok(
        !args.includes("--skip-compile") &&
          !args.includes("--registry") &&
          !args.includes("--publish-url"),
      );
      const directory = args[args.indexOf("--output") + 1]!;
      mkdirSync(directory);
      const artifact = join(directory, basename(directory) === "npm" ? "pkg.tgz" : "pkg.whl");
      writeFileSync(artifact, "checked");
      artifacts.push(artifact);
    } else {
      assert.equal(checks, 2);
      assert.ok(args.includes(dirname(artifacts[index - selected]!)));
      if (index + 1 === selected * 2) uploaded();
    }
    return jobs[index]!.handle;
  };
  const start = () =>
    publishLocalRelease(options, spawn, () => {
      checks++;
    });
  const clean = () => assert.deepEqual(readdirSync(join(root, ".tmp")), []);
  return { jobs, calls, artifacts, upload, start, clean, options, spawn };
}

describe("local release publication", () => {
  it("disables local npm publication explicitly", () => {
    assert.equal(resolveLocalRegistry("false"), undefined);
    assert.equal(resolveLocalRegistry(""), undefined);
  });

  it("keeps an explicit local npm registry unchanged", () => {
    assert.equal(resolveLocalRegistry("http://127.0.0.1:4873"), "http://127.0.0.1:4873");
  });

  it("resolves flattened publish tasks as siblings", () => {
    const npm = localPublishTaskPath("publish.ts");
    const python = localPublishTaskPath("publish-python.ts");
    assert.equal(dirname(npm), dirname(python));
    assert.equal(basename(npm), "publish.ts");
    assert.equal(basename(python), "publish-python.ts");
  });

  for (const reuseCompile of [false, true]) {
    it(`${reuseCompile ? "passes" : "omits"} --reuse-compile for the npm build`, async () => {
      const run = attempt("python", reuseCompile);
      const result = run.start();
      assert.equal(run.calls[0]![1], localPublishTaskPath("publish.ts"));
      assert.equal(run.calls[0]!.includes("--reuse-compile"), reuseCompile);
      run.jobs[0]!.succeed();
      await run.upload;
      run.jobs[1]!.succeed();
      assert.deepEqual(await result, { npm: true, python: false });
      run.clean();
    });
  }
  for (const first of [0, 1]) {
    it(`gates uploads with builder ${first} finishing first`, async () => {
      const run = attempt();
      const result = run.start();
      assert.equal(run.calls.length, 2);
      run.jobs[first]!.succeed();
      await run.jobs[first]!.handle;
      assert.equal(run.calls.length, 2);
      run.jobs[1 - first]!.succeed();
      await run.upload;
      assert.equal(run.calls[2]![1], localPublishTaskPath("publish-npm.ts"));
      assert.ok(run.calls[3]!.includes("devpi") && run.calls[3]!.includes("upload"));
      assert.ok(run.artifacts.every((path) => existsSync(path)));
      run.jobs[2]!.succeed();
      run.jobs[3]!.succeed();
      assert.deepEqual(await result, { npm: true, python: true });
      run.clean();
    });
    it(`stops the live sibling after builder ${first} fails without uploading`, async () => {
      const run = attempt();
      const result = run.start();
      run.jobs[first]!.fail();
      await assert.rejects(result, /command failed/);
      assert.ok(run.jobs[1 - first]!.stopped());
      assert.equal(run.calls.length, 2);
      run.clean();
    });
  }
  for (const disabled of ["npm", "python"] as const) {
    it(`only stages and uploads the selected ecosystem with ${disabled} disabled`, async () => {
      const run = attempt(disabled);
      const result = run.start();
      assert.equal(run.calls.length, 1);
      run.jobs[0]!.succeed();
      await run.upload;
      run.jobs[1]!.succeed();
      assert.deepEqual(await result, { npm: disabled !== "npm", python: disabled !== "python" });
      run.clean();
    });
  }
  for (const change of ["modify", "delete", "add"]) {
    it(`rejects a post-check artifact ${change} before either upload`, async () => {
      const run = attempt();
      const result = run.start();
      run.jobs[0]!.succeed();
      await run.jobs[0]!.handle;
      const path = run.artifacts[0]!;
      if (change === "delete") rmSync(path);
      else writeFileSync(change === "add" ? `${path}.tgz` : path, "changed");
      run.jobs[1]!.succeed();
      await assert.rejects(result, /artifacts changed|Empty local release/);
      assert.equal(run.calls.length, 2);
      run.clean();
    });
  }
  it("stops both uploads if the checkout changes during the builds", async () => {
    const run = attempt();
    let checks = 0;
    const result = publishLocalRelease(run.options, run.spawn, () => {
      if (++checks === 2) throw new Error("source changed");
    });
    run.jobs[0]!.succeed();
    run.jobs[1]!.succeed();
    await assert.rejects(result, /source changed/);
    assert.equal(run.calls.length, 2);
    run.clean();
  });
  it("cleans up already started children when the next launch throws", async () => {
    const run = attempt();
    await assert.rejects(
      publishLocalRelease(
        run.options,
        (...args) => {
          if (run.calls.length) throw new Error("launch failed");
          return run.spawn(...args);
        },
        () => {},
      ),
      /launch failed/,
    );
    assert.ok(run.jobs[0]!.stopped());
    run.clean();
  });
  it("reports partial uploads and stops the remaining publisher", async () => {
    const run = attempt();
    const result = run.start();
    run.jobs[0]!.succeed();
    run.jobs[1]!.succeed();
    await run.upload;
    run.jobs[2]!.fail();
    await assert.rejects(result, /partially published: npm, Python.*abc/);
    assert.ok(run.jobs[3]!.stopped());
    run.clean();
  });
  it("records completed uploads on a later failure", async () => {
    const run = attempt();
    const result = run.start();
    run.jobs[0]!.succeed();
    run.jobs[1]!.succeed();
    await run.upload;
    run.jobs[2]!.succeed();
    await run.jobs[2]!.handle;
    run.jobs[3]!.fail();
    await assert.rejects(result, /Completed: npm\. Possibly partially published: Python/);
    run.clean();
  });
});
