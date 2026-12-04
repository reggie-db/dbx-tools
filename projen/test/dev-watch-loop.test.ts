/** End-to-end coverage for `dev:watch` restart scheduling, paused mode, and browser apply. */
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  DEV_LOOP_APPLY_FILE,
  DEV_LOOP_STATE_FILE,
  parseDevLoopState,
  type DevLoopState,
} from "../src/dev-loop.ts";
import { writeAppFixture } from "./fixtures/dev-watch-app.ts";

const DEV_WATCH = join(import.meta.dirname, "../tasks/dev-watch.ts");
const SERVER = [
  'import { appendFileSync } from "node:fs";',
  'import { label } from "../shared/contract.ts";',
  'import { lib } from "@fixture/lib";',
  "appendFileSync(process.env.START_LOG!, `${label}:${lib}\\n`);",
  "setInterval(() => {}, 1 << 30);",
  "",
].join("\n");

interface Supervisor {
  readonly root: string;
  starts(): number;
  state(): DevLoopState | undefined;
  stateDir: string;
  stop(): Promise<void>;
}

async function waitFor(condition: () => boolean, label: string, timeoutMs = 10_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await Bun.sleep(25);
  }
}

async function supervise(flags: readonly string[]): Promise<Supervisor> {
  const root = mkdtempSync(join(tmpdir(), "dev-watch-loop-"));
  writeAppFixture(root);
  writeFileSync(join(root, "packages/app/server/server.ts"), SERVER);
  const log = join(root, "starts.log");
  const proc = Bun.spawn(
    [
      "bun",
      DEV_WATCH,
      "--debounce-ms",
      "100",
      ...flags,
      "bun",
      "--cwd",
      "packages/app",
      "server/server.ts",
    ],
    {
      cwd: root,
      env: { ...process.env, START_LOG: log },
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
    },
  );
  const stateDir = join(tmpdir(), "dbx-tools-dev-loop", String(proc.pid));
  const supervisor: Supervisor = {
    root,
    stateDir,
    starts: () =>
      existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean).length : 0,
    state: () => {
      const file = join(stateDir, DEV_LOOP_STATE_FILE);
      return existsSync(file) ? parseDevLoopState(readFileSync(file, "utf8")) : undefined;
    },
    stop: async () => {
      proc.kill("SIGTERM");
      await Promise.race([proc.exited, Bun.sleep(5_000)]);
      if (proc.exitCode === null) proc.kill("SIGKILL");
      rmSync(root, { recursive: true, force: true });
    },
  };
  await waitFor(() => supervisor.starts() === 1, "initial start");
  // Give chokidar time to finish its initial scan before editing.
  await Bun.sleep(750);
  return supervisor;
}

describe("development watcher loop", () => {
  it("skips UI edits and coalesces a burst of server edits into one restart", async () => {
    const watcher = await supervise([]);
    try {
      writeFileSync(
        join(watcher.root, "packages/app/client/src/App.tsx"),
        "export const App = 1;\n",
      );
      writeFileSync(join(watcher.root, "packages/ui/src/index.ts"), 'export const ui = "next";\n');
      await Bun.sleep(700);
      assert.equal(watcher.starts(), 1, "UI edits must not restart the backend");

      for (const value of ["a", "b", "c"]) {
        writeFileSync(
          join(watcher.root, "packages/app/shared/contract.ts"),
          `export const label = "${value}";\n`,
        );
        await Bun.sleep(20);
      }
      await waitFor(() => watcher.starts() === 2, "restart after server edits");
      await Bun.sleep(700);
      assert.equal(watcher.starts(), 2, "a save burst restarts exactly once");
      assert.equal(watcher.state()?.phase, "running");
      assert.deepEqual(watcher.state()?.pending, []);
    } finally {
      await watcher.stop();
    }
    assert.equal(existsSync(watcher.stateDir), false, "state directory removed on shutdown");
  });

  it("holds backend changes while paused and applies them on request", async () => {
    const watcher = await supervise(["--watch-pause"]);
    try {
      assert.equal(watcher.state()?.paused, true);
      writeFileSync(
        join(watcher.root, "packages/app/shared/contract.ts"),
        'export const label = "paused";\n',
      );
      await waitFor(
        () => watcher.state()?.pending.includes("packages/app/shared/contract.ts") === true,
        "pending backend change",
      );
      writeFileSync(
        join(watcher.root, "packages/app/client/src/App.tsx"),
        "export const App = 2;\n",
      );
      await Bun.sleep(500);
      assert.equal(watcher.starts(), 1, "paused mode holds the restart");
      assert.deepEqual(watcher.state()?.pending, ["packages/app/shared/contract.ts"]);

      writeFileSync(join(watcher.stateDir, DEV_LOOP_APPLY_FILE), String(Date.now()));
      await waitFor(() => watcher.starts() === 2, "restart after apply");
      await waitFor(() => watcher.state()?.pending.length === 0, "pending cleared");
      assert.equal(watcher.state()?.paused, true, "applying keeps paused mode");
      assert.equal(watcher.state()?.phase, "running");
    } finally {
      await watcher.stop();
    }
  });
});
