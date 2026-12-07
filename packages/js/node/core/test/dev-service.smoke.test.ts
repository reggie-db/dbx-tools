/** Live process smoke coverage for readiness, cancellation, and process-tree shutdown. */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { commandDevService, isDevService } from "../src/dev-service.ts";

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function context(cwd: string) {
  return { cwd, signal: new AbortController().signal };
}

function processAlive(pid: number | undefined): boolean {
  if (pid === undefined) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe("commandDevService", () => {
  it("waits for readiness, exports env, and stops the process tree", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dev-service-"));
    dirs.push(dir);
    const marker = join(dir, "ready");
    const pidFile = join(dir, "pid");
    const service = commandDevService({
      name: "fixture",
      command: [
        process.execPath,
        "-e",
        `require("fs").writeFileSync(${JSON.stringify(pidFile)}, String(process.pid));` +
          `setTimeout(() => require("fs").writeFileSync(${JSON.stringify(marker)}, ""), 100);` +
          "setInterval(() => {}, 1000);",
      ],
      env: { FIXTURE_URL: "http://127.0.0.1:1" },
      ready: () => existsSync(marker),
    });
    assert.equal(isDevService(service), true);
    const handle = await service.start(context(dir));
    assert.ok(handle);
    assert.equal(existsSync(marker), true);
    assert.deepEqual(handle.env, { FIXTURE_URL: "http://127.0.0.1:1" });
    const pid = Number(readFileSync(pidFile, "utf8"));
    assert.equal(processAlive(pid), true);
    await handle.stop();
    await handle.stop();
    assert.equal(processAlive(pid), false);
  });

  it("rejects when the process exits before it is ready", async () => {
    const service = commandDevService({
      name: "early-exit",
      command: [process.execPath, "-e", "process.exit(3)"],
      ready: () => false,
    });
    await assert.rejects(service.start(context(tmpdir())), /exited before it was ready/);
  });

  it("rejects and stops the process when readiness times out", async () => {
    const service = commandDevService({
      name: "never-ready",
      command: [process.execPath, "-e", "setInterval(() => {}, 1000)"],
      ready: () => false,
      readyTimeoutMs: 300,
    });
    await assert.rejects(service.start(context(tmpdir())), /not ready within 300ms/);
  });

  it("does not spawn a command after startup was cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    const service = commandDevService({
      name: "cancelled",
      command: [process.execPath, "-e", "process.exit(1)"],
    });
    await assert.rejects(service.start({ cwd: tmpdir(), signal: controller.signal }), {
      name: "AbortError",
    });
  });
});

describe("isDevService", () => {
  it("accepts only objects with a name and start function", () => {
    assert.equal(isDevService({ name: "x", start: async () => undefined }), true);
    assert.equal(isDevService({ name: "x" }), false);
    assert.equal(isDevService(undefined), false);
  });
});
