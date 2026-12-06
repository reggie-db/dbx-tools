/** Coverage for the generic development watcher and generated root task. */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import { classifyDevWatchChange, commandEntryFile } from "../src/dev-watch-graph.ts";
import { loadDevServices, parseDevServiceSelection } from "../src/dev-watch-services.ts";
import {
  DEV_RESTART_DEBOUNCE_MS,
  DEV_RESTART_KEY,
  DEV_WATCH_GENERATED_IGNORES,
} from "../src/dev-watch.ts";
import { DBXToolsNodeProject } from "../src/project-js.ts";
import { writeAppFixture } from "./fixtures/dev-watch-app.ts";
import {
  devWatchDirectories,
  devWatchServerGraph,
  devWatchTargets,
  isRestartKey,
  parseDevWatchOptions,
  parseWatchGlobOptions,
  reserveDevAppKitPorts,
  serializedWatchGlobArgs,
} from "../tasks/dev-watch.ts";

describe("development command watcher", () => {
  it("parses watcher flags before the pass-through command", () => {
    assert.deepEqual(parseDevWatchOptions(["bun", "server.ts", "--port", "3000"]), {
      command: ["bun", "server.ts", "--port", "3000"],
      debounceMs: DEV_RESTART_DEBOUNCE_MS,
      restartKey: DEV_RESTART_KEY,
      watchDisable: false,
      watchPause: false,
      watchInclude: [],
      watchExclude: [],
      watchService: [],
    });
    assert.deepEqual(
      parseDevWatchOptions([
        "--debounce-ms",
        "250",
        "--restart-key",
        "x",
        "--watch-include",
        "packages/js/ui/**",
        "--watch-exclude",
        "**/*.md",
        "bun",
        "--hot",
        "server.ts",
      ]),
      {
        command: ["bun", "--hot", "server.ts"],
        debounceMs: 250,
        restartKey: "x",
        watchDisable: false,
        watchPause: false,
        watchInclude: ["packages/js/ui/**"],
        watchExclude: ["**/*.md"],
        watchService: [],
      },
    );
    assert.equal(parseDevWatchOptions(["--watch-disable", "bun", "server.ts"]).watchDisable, true);
    assert.equal(parseDevWatchOptions(["-d", "bun", "server.ts"]).watchDisable, true);
    assert.deepEqual(
      parseDevWatchOptions([
        "--watch-include",
        "src/**",
        "--watch-include",
        "test/**",
        "bun",
        "server.ts",
      ]).watchInclude,
      ["src/**", "test/**"],
    );
    assert.throws(
      () => parseDevWatchOptions(["--debounce-ms", "-1", "bun", "server.ts"]),
      /non-negative number/,
    );
    assert.deepEqual(parseWatchGlobOptions(["--watch-exclude", "**", "--profile", "unused"]), {
      watchDisable: false,
      watchPause: false,
      watchInclude: [],
      watchExclude: ["**"],
    });
    assert.deepEqual(parseWatchGlobOptions(["-d", "--profile", "unused"]).watchDisable, true);
    assert.deepEqual(
      serializedWatchGlobArgs({
        watchDisable: false,
        watchPause: false,
        watchInclude: ["packages/js/ui/**"],
        watchExclude: ["**/*.md"],
      }),
      ["--watch-include", "packages/js/ui/**", "--watch-exclude", "**/*.md"],
    );
    assert.deepEqual(
      serializedWatchGlobArgs({
        watchDisable: true,
        watchPause: true,
        watchInclude: [],
        watchExclude: [],
      }),
      ["--watch-disable", "--watch-pause"],
    );
  });

  it("matches the configured restart key case-insensitively", () => {
    assert.equal(isRestartKey("r", "r"), true);
    assert.equal(isRestartKey("R", "r"), true);
    assert.equal(isRestartKey("x", "r"), false);
  });

  it("watches the command package and transitive workspace dependencies", () => {
    const root = mkdtempSync(join(tmpdir(), "dev-watch-graph-"));
    try {
      writeFileSync(join(root, "package.json"), '{"name":"fixture-root"}\n');
      writeFileSync(
        join(root, "pnpm-workspace.yaml"),
        'packages:\n  - "packages/app"\n  - "packages/lib"\n  - "packages/other"\n',
      );
      for (const directory of ["app", "lib", "other"]) {
        mkdirSync(join(root, "packages", directory, "src"), { recursive: true });
        writeFileSync(join(root, "packages", directory, "src", "index.ts"), "export {};\n");
      }
      writeFileSync(
        join(root, "packages/app/package.json"),
        '{"name":"@fixture/app","dependencies":{"@fixture/lib":"workspace:^"}}\n',
      );
      writeFileSync(join(root, "packages/lib/package.json"), '{"name":"@fixture/lib"}\n');
      writeFileSync(join(root, "packages/other/package.json"), '{"name":"@fixture/other"}\n');
      mkdirSync(join(root, "packages/app/..cache"), { recursive: true });
      writeFileSync(join(root, "packages/app/..cache/server.ts"), "export {};\n");

      const expected = [resolve(root, "packages/app"), resolve(root, "packages/lib")].sort();
      assert.deepEqual(devWatchDirectories(["bun", "packages/app/src/index.ts"], root), expected);
      assert.deepEqual(
        devWatchDirectories(["bun", "run", "--filter", "@fixture/app", "dev"], root),
        expected,
      );
      assert.deepEqual(
        devWatchDirectories(["bun", "--cwd", "packages/app", "src/index.ts"], root),
        expected,
      );
      assert.deepEqual(
        devWatchDirectories(["bun", "packages/app/..cache/server.ts"], root),
        expected,
      );
      assert.deepEqual(
        devWatchTargets(["bun", "packages/app/src/index.ts"], root, [], ["**/*.md"]),
        { paths: expected, ignore: [...DEV_WATCH_GENERATED_IGNORES, "**/*.md"] },
      );
      assert.deepEqual(
        devWatchTargets(["bun", "packages/app/src/index.ts"], root, ["packages/other/**"], []),
        { paths: ["packages/other/**"], ignore: [...DEV_WATCH_GENERATED_IGNORES] },
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("restarts only for changes in the server module graph", async () => {
    const root = mkdtempSync(join(tmpdir(), "dev-watch-classify-"));
    try {
      writeAppFixture(root);
      const command = ["bun", "--cwd", "packages/app", "server/server.ts"];
      assert.equal(
        commandEntryFile(
          command.slice(0, 1).concat("server/server.ts"),
          join(root, "packages/app"),
        ),
        join(root, "packages/app/server/server.ts"),
      );
      const graph = await devWatchServerGraph(command, root, root);
      assert.ok(graph, "server graph traced");
      const kind = (path: string) => classifyDevWatchChange(join(root, path), graph);
      assert.equal(kind("packages/app/client/src/App.tsx"), "frontend");
      assert.equal(kind("packages/ui/src/index.ts"), "frontend");
      assert.equal(kind("packages/app/shared/appkit-types/serving.d.ts"), "frontend");
      assert.equal(kind("packages/app/shared/contract.ts"), "backend");
      // AppKit loads the Vite config at runtime, so its imports are backend code.
      assert.equal(kind("packages/app/client/vite.config.ts"), "backend");
      assert.equal(kind("packages/app/shared/vite-plugin.ts"), "backend");
      assert.equal(kind("packages/lib/src/index.ts"), "backend");
      assert.equal(kind("packages/app/server/not-imported.ts"), "backend");
      assert.equal(kind("packages/app/databricks.yml"), "backend");
      assert.equal(kind("packages/ui/package.json"), "backend");
      assert.equal(
        classifyDevWatchChange(join(root, "packages/app/client/src/App.tsx"), undefined),
        "backend",
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("adds newly imported server modules after the graph is traced again", async () => {
    const root = mkdtempSync(join(tmpdir(), "dev-watch-refresh-"));
    try {
      writeAppFixture(root);
      const command = ["bun", "--cwd", "packages/app", "server/server.ts"];
      const added = join(root, "packages/app/shared/added.ts");
      writeFileSync(added, "export const added = 1;\n");
      const before = await devWatchServerGraph(command, root, root);
      assert.equal(classifyDevWatchChange(added, before), "frontend");
      writeFileSync(
        join(root, "packages/app/server/server.ts"),
        'import "../shared/added.ts";\n' +
          readFileSync(join(root, "packages/app/server/server.ts"), "utf8"),
      );
      const after = await devWatchServerGraph(command, root, root);
      assert.equal(classifyDevWatchChange(added, after), "backend");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("generates the argv-safe root task with argument forwarding", () => {
    process.env.PROJEN_DISABLE_POST = "1";
    const outdir = mkdtempSync(join(tmpdir(), "dev-watch-task-"));
    try {
      const root = new DBXToolsNodeProject({
        name: "dev-watch-fixture",
        outdir,
        defaultTagMixins: false,
      });
      root.synth();

      const tasks = JSON.parse(readFileSync(join(outdir, ".projen/tasks.json"), "utf8")) as {
        tasks: Record<string, { steps?: Array<{ execArgs?: string[]; receiveArgs?: boolean }> }>;
      };
      assert.deepEqual(tasks.tasks["dev:watch"]?.steps?.[0], {
        execArgs: ["bun", "node_modules/@dbx-tools/projen/tasks/dev-watch.ts"],
        receiveArgs: true,
      });
    } finally {
      rmSync(outdir, { recursive: true, force: true });
    }
  });
});

describe("development services", () => {
  it("parses module and export selections", () => {
    assert.deepEqual(parseDevServiceSelection("@dbx-tools/tunnel#tunnelDevService"), {
      module: "@dbx-tools/tunnel",
      exportName: "tunnelDevService",
    });
    assert.deepEqual(parseDevServiceSelection("./services.ts"), {
      module: "./services.ts",
      exportName: "default",
    });
    assert.throws(() => parseDevServiceSelection(" "), /invalid dev service selection/);
  });

  it("loads services, arrays, and factories from the working directory", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dev-watch-services-"));
    try {
      writeFileSync(
        join(dir, "services.ts"),
        [
          "const service = (name: string) => ({ name, start: async () => undefined });",
          'export default service("one");',
          'export const many = [service("two"), service("three")];',
          'export const factory = () => service("four");',
          "export const invalid = { name: 1 };",
          "",
        ].join("\n"),
      );
      const services = await loadDevServices(
        ["./services.ts", "./services.ts#many", "./services.ts#factory"],
        dir,
      );
      assert.deepEqual(
        services.map(({ name }) => name),
        ["one", "two", "three", "four"],
      );
      await assert.rejects(loadDevServices(["./services.ts#missing"], dir), /no export "missing"/);
      await assert.rejects(loadDevServices(["./services.ts#invalid"], dir), /is not a dev service/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it(
    "pins the app port instead of moving it when services depend on it",
    { timeout: 20_000 },
    async () => {
      const server = createServer();
      await new Promise<void>((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
      const port = (server.address() as { port: number }).port;
      try {
        await assert.rejects(
          reserveDevAppKitPorts({ app: port, hmr: port + 1 }, {}, true),
          new RegExp(`AppKit port ${port} is still in use`),
        );
      } finally {
        await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
      }
    },
  );
});
