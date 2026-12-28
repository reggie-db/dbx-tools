/** Live filesystem/process smoke coverage for watcher scheduling and browser apply. */
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { writeAppFixture } from "./dev-watch-app.ts";
import {
  DEV_LOOP_APPLY_FILE,
  DEV_LOOP_STATE_FILE,
  parseDevLoopState,
  type DevLoopState,
} from "../src/watch/dev-loop.ts";

const DEV_WATCH = join(import.meta.dirname, "../src/watch/supervisor.ts");
const DEV_COMMAND = join(import.meta.dirname, "../bin/dev.ts");
const SERVER = [
  'import { appendFileSync } from "node:fs";',
  'import { label } from "../shared/contract.ts";',
  'import { lib } from "@fixture/lib";',
  'appendFileSync(process.env.START_LOG!, `${label}:${lib}:${process.env.SERVICE_TOKEN ?? ""}\\n`);',
  "appendFileSync(process.env.CHILD_PID_LOG!, `${process.pid}\\n`);",
  "setInterval(() => {}, 1 << 30);",
  "",
].join("\n");

const SERVICE = [
  'import { appendFileSync } from "node:fs";',
  "export default {",
  '  name: "fixture",',
  "  async start() {",
  "    appendFileSync(process.env.SERVICE_LOG!, `start:${process.pid}\\n`);",
  "    return {",
  '      env: { SERVICE_TOKEN: "from-service" },',
  '      async stop() { appendFileSync(process.env.SERVICE_LOG!, "stop\\n"); },',
  "    };",
  "  },",
  "};",
  "",
].join("\n");

interface Supervisor {
  readonly root: string;
  starts(): number;
  startLines(): string[];
  serviceEvents(): string[];
  crashBackend(): void;
  exited(): Promise<number>;
  state(): DevLoopState | undefined;
  stateDir: string;
  stop(): Promise<void>;
  cleanup(): void;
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
  writeFileSync(join(root, "services.ts"), SERVICE);
  const log = join(root, "starts.log");
  const serviceLog = join(root, "service.log");
  const childPidLog = join(root, "child-pids.log");
  const lines = (file: string) =>
    existsSync(file) ? readFileSync(file, "utf8").split("\n").filter(Boolean) : [];
  const proc = Bun.spawn(
    [
      "bun",
      DEV_WATCH,
      "--watch-debounce-ms",
      "100",
      ...flags,
      "bun",
      "--cwd",
      "packages/app",
      "server/server.ts",
    ],
    {
      cwd: root,
      env: {
        ...process.env,
        START_LOG: log,
        SERVICE_LOG: serviceLog,
        CHILD_PID_LOG: childPidLog,
        CHOKIDAR_USEPOLLING: "1",
      },
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
    },
  );
  const stateDir = join(tmpdir(), "dbx-tools-dev-loop", String(proc.pid));
  const supervisor: Supervisor = {
    root,
    stateDir,
    starts: () => lines(log).length,
    startLines: () => lines(log),
    serviceEvents: () => lines(serviceLog),
    crashBackend: () => {
      const pid = Number(lines(childPidLog).at(-1));
      if (!Number.isInteger(pid) || pid <= 0) throw new Error("backend PID was not recorded");
      process.kill(pid, "SIGKILL");
    },
    exited: () => proc.exited,
    state: () => {
      const file = join(stateDir, DEV_LOOP_STATE_FILE);
      return existsSync(file) ? parseDevLoopState(readFileSync(file, "utf8")) : undefined;
    },
    stop: async () => {
      proc.kill("SIGTERM");
      await Promise.race([proc.exited, Bun.sleep(5_000)]);
      if (proc.exitCode === null) proc.kill("SIGKILL");
    },
    cleanup: () => rmSync(root, { recursive: true, force: true }),
  };
  await waitFor(() => supervisor.starts() === 1, "initial start");
  // Give chokidar time to finish its initial scan before editing.
  await Bun.sleep(750);
  return supervisor;
}

describe("development watcher loop", () => {
  it("keeps linked backend mappings across watcher restarts", async () => {
    const root = mkdtempSync(join(tmpdir(), "dev-link-watch-"));
    const linkedRoot = mkdtempSync(join(tmpdir(), "dev-link-source-"));
    writeAppFixture(root);
    const linkedPackage = join(linkedRoot, "backend");
    mkdirSync(linkedPackage, { recursive: true });
    writeFileSync(
      join(linkedPackage, "package.json"),
      '{"name":"@fixture/linked-backend","exports":"./index.ts"}\n',
    );
    writeFileSync(join(linkedPackage, "index.ts"), 'export const linked = "linked";\n');
    const server = join(root, "packages/app/server/server.ts");
    const log = join(root, "linked-starts.log");
    const source = (version: string) =>
      [
        'import { appendFileSync } from "node:fs";',
        'import { linked } from "@fixture/linked-backend";',
        `appendFileSync(process.env.START_LOG!, \`\${linked}:${version}\\n\`);`,
        "setInterval(() => {}, 1 << 30);",
        "",
      ].join("\n");
    writeFileSync(server, source("first"));
    const proc = Bun.spawn(
      [
        process.execPath,
        DEV_COMMAND,
        "--link",
        "--watch",
        "--no-link-cache",
        "--link-root",
        linkedRoot,
        "--watch-debounce-ms",
        "0",
        "--",
        process.execPath,
        "--cwd",
        "packages/app",
        "server/server.ts",
      ],
      {
        cwd: root,
        env: {
          ...process.env,
          NODE_ENV: "development",
          START_LOG: log,
          CHOKIDAR_USEPOLLING: "1",
        },
        stdin: "ignore",
        stdout: "ignore",
        stderr: "ignore",
      },
    );
    const lines = () =>
      existsSync(log) ? readFileSync(log, "utf8").split("\n").filter(Boolean) : [];
    try {
      await waitFor(() => lines().length === 1, "linked backend initial start");
      await Bun.sleep(750);
      writeFileSync(server, source("second"));
      await waitFor(() => lines().length === 2, "linked backend restart");
      assert.deepEqual(lines(), ["linked:first", "linked:second"]);
    } finally {
      proc.kill("SIGTERM");
      await Promise.race([proc.exited, Bun.sleep(5_000)]);
      if (proc.exitCode === null) proc.kill("SIGKILL");
      rmSync(root, { recursive: true, force: true });
      rmSync(linkedRoot, { recursive: true, force: true });
    }
  });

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
      }
      await waitFor(() => watcher.starts() === 2, "restart after server edits");
      await Bun.sleep(700);
      assert.equal(watcher.starts(), 2, "a save burst restarts exactly once");
      assert.equal(watcher.state()?.phase, "running");
      assert.deepEqual(watcher.state()?.pending, []);
    } finally {
      await watcher.stop();
      watcher.cleanup();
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
      watcher.cleanup();
    }
  });

  it("keeps a selected service across backend restarts and stops it on exit", async () => {
    const watcher = await supervise(["--watch-service", "./services.ts"]);
    try {
      assert.deepEqual(watcher.startLines(), ["contract:lib:from-service"]);
      writeFileSync(
        join(watcher.root, "packages/app/shared/contract.ts"),
        'export const label = "next";\n',
      );
      await waitFor(() => watcher.starts() === 2, "restart after server edit");
      assert.deepEqual(watcher.startLines().at(-1), "next:lib:from-service");
      const events = watcher.serviceEvents();
      assert.equal(events.length, 1, "the service starts once and survives the restart");
      assert.match(events[0]!, /^start:\d+$/);
      await watcher.stop();
      assert.deepEqual(watcher.serviceEvents().at(-1), "stop", "the service stops on exit");
    } finally {
      await watcher.stop();
      watcher.cleanup();
    }
  });

  it("stops its dev service when the backend exits unexpectedly", async () => {
    const watcher = await supervise(["--watch-pause", "--watch-service", "./services.ts"]);
    try {
      assert.equal(watcher.state()?.paused, true);
      assert.equal(watcher.serviceEvents().length, 1);
      watcher.crashBackend();
      const exitCode = await watcher.exited();
      assert.notEqual(exitCode, 0);
      assert.equal(watcher.starts(), 1, "an unexpected failure must not restart the backend");
      assert.equal(watcher.serviceEvents().at(-1), "stop", "the linked dev service stops too");
      assert.equal(existsSync(watcher.stateDir), false, "state directory removed on failure");
    } finally {
      await watcher.stop();
      watcher.cleanup();
    }
  });
});
