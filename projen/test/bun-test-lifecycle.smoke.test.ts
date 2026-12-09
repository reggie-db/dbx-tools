/** Live smoke coverage for Bun's native test-worker and descendant cleanup. */
import assert from "node:assert/strict";
import {
  closeSync,
  existsSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { BUN_CORRECTNESS_ARGS } from "../src/workspace-validation.ts";

// Bun propagates --no-orphans to child runtimes through this environment variable.
const NO_ORPHANS_ENV = "BUN_FEATURE_FLAG_NO_ORPHANS";

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ESRCH") return false;
    throw error;
  }
}

async function waitFor(condition: () => boolean, label: string): Promise<void> {
  const deadline = Date.now() + 10_000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await Bun.sleep(25);
  }
}

async function exercise(
  parallel: "--parallel" | "--parallel=1" | undefined,
  mode: "success" | "failure" | "SIGINT" | "SIGTERM" | "SIGKILL" | "parent-loss",
  protect = true,
): Promise<void> {
  const root = mkdtempSync(join(tmpdir(), "bun-test-lifecycle-"));
  const pidFile = join(root, "descendant-pids");
  const runnerPidFile = join(root, "runner-pid");
  const logFile = join(root, "output.log");
  const testFile = join(root, "lifecycle.test.ts");
  const companionFile = join(root, "companion.test.ts");
  // Ignore graceful termination; parent-loss protection must propagate from the runner.
  const descendant = `
import { writeFileSync } from "node:fs";
process.on("SIGINT", () => {});
process.on("SIGTERM", () => {});
setInterval(() => {}, 1 << 30);
writeFileSync(${JSON.stringify(pidFile)}, [process.ppid, process.pid].join("\\n"));
process.send("ready");
`;
  writeFileSync(
    testFile,
    `
import { test } from "bun:test";
import { spawn } from "node:child_process";
import { once } from "node:events";
test("starts a stubborn descendant", async () => {
  const child = spawn(process.execPath, ["--eval", ${JSON.stringify(descendant)}], {
    stdio: ["ignore", "ignore", "ignore", "ipc"],
  });
  await once(child, "message");
  child.disconnect();
  child.unref();
  if (${JSON.stringify(mode)} === "failure") throw new Error("fixture failure");
  if (${JSON.stringify(mode)} !== "success") {
    setInterval(() => {}, 1 << 30);
    await new Promise(() => {});
  }
});
`,
  );
  // Two files force Bun's parallel runner to use a real --test-worker subprocess.
  writeFileSync(companionFile, 'import { test } from "bun:test"; test("companion", () => {});\n');
  const argv = [
    process.execPath,
    "test",
    ...(parallel ? [parallel] : []),
    ...BUN_CORRECTNESS_ARGS.filter((arg) => protect || arg !== "--no-orphans"),
    testFile,
    companionFile,
  ];
  if (mode === "parent-loss") {
    const launcher = join(root, "launcher.ts");
    writeFileSync(
      launcher,
      `
import { writeFileSync } from "node:fs";
const child = Bun.spawn(${JSON.stringify(argv)}, { stdin: "ignore", stdout: "inherit", stderr: "inherit" });
writeFileSync(${JSON.stringify(runnerPidFile)}, String(child.pid));
await child.exited;
`,
    );
    argv.splice(0, argv.length, process.execPath, launcher);
  }
  const output = openSync(logFile, "w");
  const env = { ...process.env };
  delete env[NO_ORPHANS_ENV];
  const proc = Bun.spawn(argv, {
    cwd: root,
    env,
    stdin: "ignore",
    stdout: output,
    stderr: output,
  });
  closeSync(output);
  let exited = false;
  void proc.exited.then(() => {
    exited = true;
  });
  const recordedPids = () =>
    existsSync(pidFile) ? readFileSync(pidFile, "utf8").split("\n").map(Number) : [];
  const pids = () => [
    proc.pid,
    ...(existsSync(runnerPidFile) ? [Number(readFileSync(runnerPidFile, "utf8"))] : []),
    ...recordedPids(),
  ];
  try {
    await waitFor(() => existsSync(pidFile) || exited, "descendant readiness");
    assert.ok(existsSync(pidFile), readFileSync(logFile, "utf8"));
    const [worker, descendantPid] = recordedPids();
    assert.ok(
      worker && descendantPid && pids().every((pid) => Number.isSafeInteger(pid) && pid > 0),
    );
    if (parallel === "--parallel") {
      const runner =
        mode === "parent-loss" ? Number(readFileSync(runnerPidFile, "utf8")) : proc.pid;
      assert.notEqual(worker, runner, "native isolated test worker exercised");
    }
    if (mode === "parent-loss") proc.kill("SIGKILL");
    else if (mode === "SIGINT" || mode === "SIGTERM" || mode === "SIGKILL") proc.kill(mode);
    await waitFor(() => exited, "runner exit");
    if (mode === "success" || mode === "failure") {
      assert.equal(proc.exitCode, mode === "success" ? 0 : 1, readFileSync(logFile, "utf8"));
    }
    if (protect) {
      await waitFor(() => pids().every((pid) => !alive(pid)), "test worker and descendant cleanup");
    } else {
      assert.equal(alive(descendantPid), true, "unprotected runner reproduces the descendant leak");
    }
  } finally {
    // Only terminate process identities created and recorded by this fixture.
    for (const pid of pids()) {
      if (Number.isSafeInteger(pid) && pid > 0 && alive(pid)) process.kill(pid, "SIGKILL");
    }
    await waitFor(() => pids().every((pid) => !alive(pid)), "fixture cleanup");
    rmSync(root, { recursive: true, force: true });
  }
}

describe("Bun test lifecycle", { skip: process.platform === "win32" }, () => {
  it("reproduces a surviving descendant without the native guard", async () => {
    await exercise("--parallel", "success", false);
  });

  for (const parallel of ["--parallel", "--parallel=1", undefined] as const) {
    for (const mode of ["success", "failure", "SIGINT", "SIGTERM"] as const) {
      it(`cleans workers and descendants after ${mode} (${parallel ?? "serial"})`, async () => {
        await exercise(parallel, mode);
      });
    }
  }

  it("cleans parallel workers and descendants after abrupt launcher loss", async () => {
    await exercise("--parallel", "parent-loss");
  });

  it("cleans parallel workers and descendants after abrupt runner loss", async () => {
    await exercise("--parallel", "SIGKILL");
  });
});
