import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { DEV_LOOP_APPLY_FILE } from "../src/dev-loop.ts";
import { DEV_WATCH_SCRIPT } from "../src/dev-watch.ts";
import { writeAppFixture } from "./fixtures/dev-watch-app.ts";

const DEV_WATCH = join(import.meta.dirname, "../tasks", DEV_WATCH_SCRIPT);
const CORE = fileURLToPath(import.meta.resolve("@dbx-tools/core"));
const TREE = `
import { spawn } from "node:child_process";
import { appendFileSync, writeFileSync } from "node:fs";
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
child.stdout.once("data", () => writeFileSync(pidFile, JSON.stringify([process.pid, child.pid])));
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
  for (let attempt = 0; attempt < 160; attempt++) {
    if (condition()) return;
    await Bun.sleep(25);
  }
  assert.ok(condition(), "process lifecycle condition was not reached");
}

async function fixture(
  options: { stubborn?: boolean; parent?: boolean; pending?: boolean; rootExits?: boolean } = {},
) {
  const root = mkdtempSync(join(tmpdir(), "dev-watch-shutdown-"));
  writeAppFixture(root);
  const treePath = join(root, "tree.ts");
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
    process.execPath,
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
    process.execPath,
    treePath,
    backendPids,
    backendTerm,
    options.rootExits ? "root-exits" : options.stubborn ? "true" : "",
  ];
  const parentState = join(root, "parent.json");
  if (options.parent) {
    const launcher = join(root, "launcher.ts");
    writeFileSync(
      launcher,
      `import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
const child = spawn(${JSON.stringify(argv[0])}, ${JSON.stringify(argv.slice(1))}, { stdio: "ignore", detached: true });
writeFileSync(${JSON.stringify(parentState)}, String(child.pid));
setInterval(() => {}, 1000);`,
    );
    argv.splice(0, argv.length, process.execPath, launcher);
  }
  const proc = Bun.spawn(argv, {
    cwd: root,
    env: { ...process.env, DEV_WATCH_SERVICE: "" },
    stdin: "ignore",
    stdout: "ignore",
    stderr: "ignore",
  });
  const pids = (path: string): number[] =>
    existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as number[]) : [];
  const supervisorPid = () =>
    options.parent && existsSync(parentState)
      ? Number(readFileSync(parentState, "utf8"))
      : proc.pid;
  const descendants = () => [...pids(servicePids), ...pids(backendPids)];
  const cleanup = async () => {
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
