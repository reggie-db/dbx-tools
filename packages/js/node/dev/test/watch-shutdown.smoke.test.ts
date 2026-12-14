import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { writeAppFixture } from "./dev-watch-app.ts";
import { DEV_LOOP_APPLY_FILE } from "../src/watch/dev-loop.ts";
import { portFree, waitForPortFree } from "../src/watch/ports.ts";

const DEV_WATCH = join(import.meta.dirname, "../src/watch/supervisor.ts");
const CORE = fileURLToPath(import.meta.resolve("@dbx-tools/core"));
const TREE = `
import { spawn } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
const [pidFile, termFile, stubborn] = process.argv.slice(2);
const child = spawn(process.execPath, ["-e", \
  'for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => { if (!process.env.STUBBORN) process.exit(0); }); process.stdout.write("ready"); setInterval(() => {}, 1000);'], {
  detached: true,
  env: { ...process.env, STUBBORN: stubborn },
  stdio: ["ignore", "pipe", "ignore"],
});
for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => {
  appendFileSync(termFile, signal + "\\n");
  if (!stubborn || stubborn === "root-exits") process.exit(0);
});
child.stdout.once("data", () => {
  const listener = createServer((socket) => socket.end("ready"));
  listener.listen(0, "127.0.0.1", () => {
    writeFileSync(pidFile + ".port", String(listener.address().port));
    writeFileSync(pidFile, JSON.stringify([process.pid, child.pid]));
  });
});
setInterval(() => {}, 1000);
`;

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ESRCH") return false;
    throw error;
  }
}

async function until(condition: () => boolean): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (!condition()) {
    if (Date.now() >= deadline) {
      throw new Error("smoke condition was not met within 5 seconds");
    }
    await Bun.sleep(25);
  }
}

async function fixture(
  options: {
    stubborn?: boolean;
    parent?: boolean;
    pending?: boolean;
    rootExits?: boolean;
    group?: boolean;
    runtime?: string;
  } = {},
) {
  const root = mkdtempSync(join(tmpdir(), "dev-watch-shutdown-"));
  writeAppFixture(root);
  const treePath = join(root, "tree.mjs");
  const servicePids = join(root, "service.json");
  const backendPids = join(root, "backend.json");
  const backendTerm = join(root, "backend.term");
  writeFileSync(treePath, TREE);
  writeFileSync(
    join(root, "services.ts"),
    `import { commandDevService } from ${JSON.stringify(CORE)};
import { existsSync } from "node:fs";
export default commandDevService({
  name: "process-tree",
  command: ${JSON.stringify([
    options.runtime ?? process.execPath,
    treePath,
    servicePids,
    join(root, "service.term"),
    options.rootExits ? "root-exits" : options.stubborn ? "true" : "",
  ])},
  termination: { terminateTimeout: ${options.pending ? 0 : 2000}, killTimeout: 1000 },
  ready: () => ${options.pending ? "new Promise(() => {})" : `existsSync(${JSON.stringify(servicePids)})`},
});`,
  );
  const argv = [
    process.execPath,
    DEV_WATCH,
    "--watch-service",
    "./services.ts",
    options.runtime ?? process.execPath,
    treePath,
    backendPids,
    backendTerm,
    options.rootExits ? "root-exits" : options.stubborn ? "true" : "",
  ];
  const parentState = join(root, "parent.json");
  if (options.parent || options.group) {
    const launcher = join(root, "launcher.ts");
    writeFileSync(
      launcher,
      `import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
const child = spawn(${JSON.stringify(argv[0])}, ${JSON.stringify(argv.slice(1))}, { stdio: "ignore", detached: ${Boolean(options.parent)} });
writeFileSync(${JSON.stringify(parentState)}, String(child.pid));
setInterval(() => {}, 1000);`,
    );
    argv.splice(0, argv.length, process.execPath, launcher);
  }
  const spawnOptions = {
    cwd: root,
    // Exercise the supervisor's cleanup, not Bun's inherited orphan reaper.
    env: {
      ...process.env,
      DEV_WATCH_SERVICE: "",
      BUN_FEATURE_FLAG_NO_ORPHANS: "0",
      CHOKIDAR_USEPOLLING: "1",
    },
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
  } as const;
  const groupLauncher = options.group
    ? spawn(argv[0]!, argv.slice(1), {
        cwd: spawnOptions.cwd,
        env: spawnOptions.env,
        stdio: "ignore",
        detached: true,
      })
    : undefined;
  const proc = groupLauncher
    ? {
        pid: groupLauncher.pid!,
        kill: (signal: NodeJS.Signals) => groupLauncher.kill(signal),
        exited: new Promise<number>((resolve) =>
          groupLauncher.once("exit", (code) => resolve(code ?? 1)),
        ),
      }
    : Bun.spawn(argv, spawnOptions);
  const pids = (path: string): number[] =>
    existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as number[]) : [];
  const supervisorPid = () =>
    (options.parent || options.group) && existsSync(parentState)
      ? Number(readFileSync(parentState, "utf8"))
      : proc.pid;
  const descendants = () => [...pids(servicePids), ...pids(backendPids)];
  const cleanup = async () => {
    if (options.group) {
      try {
        process.kill(-proc.pid, "SIGKILL");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      }
    }
    for (const pid of [proc.pid, supervisorPid(), ...descendants()]) {
      if (alive(pid)) process.kill(pid, "SIGKILL");
    }
    await proc.exited;
    rmSync(root, { recursive: true, force: true });
  };
  try {
    await until(() => pids(servicePids).length === 2);
    if (!options.pending) await until(() => pids(backendPids).length === 2);
  } catch (error) {
    await cleanup();
    throw error;
  }
  return {
    proc,
    servicePids,
    descendants,
    backendTerm,
    backendPids,
    supervisorPid,
    stateDir: join(tmpdir(), "dbx-tools-dev-loop", String(supervisorPid())),
    cleanup,
  };
}

for (const signal of ["SIGTERM", "SIGINT", "SIGHUP", "SIGQUIT"] as const) {
  it(`stops the backend, service, and detached grandchildren on ${signal}`, async () => {
    const running = await fixture();
    const pids = running.descendants();
    try {
      running.proc.kill(signal);
      await until(() => !alive(running.proc.pid) && pids.every((pid) => !alive(pid)));
      assert.equal(existsSync(running.stateDir), false);
    } finally {
      await running.cleanup();
    }
  });
}

it("force-stops all owned process trees on a second interrupt", async () => {
  const running = await fixture({ stubborn: true });
  const pids = running.descendants();
  try {
    running.proc.kill("SIGINT");
    await until(() => existsSync(running.backendTerm));
    running.proc.kill("SIGINT");
    await until(() => !alive(running.proc.pid) && pids.every((pid) => !alive(pid)));
    assert.equal(existsSync(running.stateDir), false);
  } finally {
    await running.cleanup();
  }
});

it("awaits a backend stop already in progress when shutdown interrupts a restart", async () => {
  const running = await fixture({ stubborn: true });
  const pids = running.descendants();
  try {
    writeFileSync(join(running.stateDir, DEV_LOOP_APPLY_FILE), "restart");
    await until(() => existsSync(running.backendTerm));
    running.proc.kill("SIGTERM");
    await until(() => !alive(running.proc.pid) && pids.every((pid) => !alive(pid)));
    assert.equal(existsSync(running.stateDir), false);
  } finally {
    await running.cleanup();
  }
});

it("force-stops retained grandchildren after their backend and service parents exit", async () => {
  const running = await fixture({ rootExits: true });
  const pids = running.descendants();
  try {
    running.proc.kill("SIGINT");
    await until(() => !alive(pids[0]!) && !alive(pids[2]!));
    assert.equal(alive(pids[1]!), true);
    assert.equal(alive(pids[3]!), true);
    running.proc.kill("SIGINT");
    await until(() => !alive(running.proc.pid) && pids.every((pid) => !alive(pid)));
  } finally {
    await running.cleanup();
  }
});

it("cancels a pending service readiness predicate without starting a backend", async () => {
  const running = await fixture({ pending: true });
  const pids = running.descendants();
  try {
    running.proc.kill("SIGTERM");
    await until(() => !alive(running.proc.pid) && pids.every((pid) => !alive(pid)));
    assert.equal(existsSync(running.backendPids), false);
  } finally {
    await running.cleanup();
  }
});

it("shuts down the watcher and its process trees after its launcher is killed", async () => {
  const running = await fixture({ parent: true });
  const pids = running.descendants();
  try {
    running.proc.kill("SIGKILL");
    await running.proc.exited;
    await until(() => !alive(running.supervisorPid()) && pids.every((pid) => !alive(pid)));
    assert.equal(existsSync(running.stateDir), false);
  } finally {
    await running.cleanup();
  }
});

it(
  "restarts an attached backend and releases both listeners when its launcher group dies",
  {
    skip: process.platform === "win32",
  },
  async () => {
    const running = await fixture({ group: true, runtime: "node" });
    try {
      const [servicePid, serviceGrandchild, backendPid, backendGrandchild] = running.descendants();
      const servicePort = Number(readFileSync(`${running.servicePids}.port`, "utf8"));
      const backendPort = Number(readFileSync(`${running.backendPids}.port`, "utf8"));
      assert.equal(await portFree(servicePort), false);
      assert.equal(await portFree(backendPort), false);

      writeFileSync(join(running.stateDir, DEV_LOOP_APPLY_FILE), "restart");
      await until(() => running.descendants()[2] !== backendPid);
      const [nextServicePid, nextServiceGrandchild, nextBackendPid, nextBackendGrandchild] =
        running.descendants();
      assert.equal(nextServicePid, servicePid);
      assert.equal(nextServiceGrandchild, serviceGrandchild);
      assert.notEqual(nextBackendPid, backendPid);
      assert.notEqual(nextBackendGrandchild, backendGrandchild);
      await until(() => !alive(backendPid!) && !alive(backendGrandchild!));
      assert.equal(await waitForPortFree(backendPort, 5_000), true);

      process.kill(-running.proc.pid, "SIGKILL");
      await running.proc.exited;
      await until(
        () => !alive(running.supervisorPid()) && !alive(servicePid!) && !alive(nextBackendPid!),
      );
      assert.equal(await waitForPortFree(servicePort, 5_000), true);
      const nextBackendPort = Number(readFileSync(`${running.backendPids}.port`, "utf8"));
      assert.equal(await waitForPortFree(nextBackendPort, 5_000), true);
    } finally {
      await running.cleanup();
    }
  },
);
