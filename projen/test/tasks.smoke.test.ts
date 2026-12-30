import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { TasksManifest } from "projen";
import { DBXToolsNodeProject, DBXToolsTypeScriptProject } from "../src/project-js.ts";

type TaskManifest = Required<Pick<TasksManifest, "tasks">>;

function synthTasks(vitestFiles: readonly string[] = []): {
  root: TaskManifest;
  child: TaskManifest;
  packageJson: { devDependencies?: Record<string, string> };
  prettierIgnore: string;
  gitignore: string;
  attributes: string;
} {
  process.env.PROJEN_DISABLE_POST = "1";
  const outdir = mkdtempSync(join(tmpdir(), "workspace-tasks-"));
  const root = new DBXToolsNodeProject({
    name: "workspace-tasks-fixture",
    outdir,
    defaultTagMixins: false,
    extraWorkspaceMembers: ["tooling"],
    serialTestFiles: ["test/serial.test.ts"],
  });
  new DBXToolsTypeScriptProject({
    parent: root,
    outdir: "packages/member",
    name: "@fixture/member",
    vitestFiles,
  });
  for (const file of vitestFiles) {
    mkdirSync(join(outdir, "packages/member", file, ".."), { recursive: true });
    writeFileSync(join(outdir, "packages/member", file), "export {};\n");
  }
  root.addTask("py:test", { exec: "uv run pytest" });
  root.addTask("py:test:all", { exec: "uv run pytest" });
  mkdirSync(join(outdir, "test"), { recursive: true });
  writeFileSync(join(outdir, "test/serial.test.ts"), "export {};\n");
  writeFileSync(join(outdir, "test/root.test.ts"), "export {};\n");
  writeFileSync(join(outdir, "test/root.integration.test.ts"), "export {};\n");
  writeFileSync(join(outdir, "test/root.smoke.test.ts"), "export {};\n");
  root.synth();

  const read = (path: string): TaskManifest =>
    JSON.parse(readFileSync(path, "utf8")) as TaskManifest;
  return {
    root: read(join(outdir, ".projen/tasks.json")),
    child: read(join(outdir, "packages/member/.projen/tasks.json")),
    packageJson: JSON.parse(readFileSync(join(outdir, "package.json"), "utf8")) as {
      devDependencies?: Record<string, string>;
    },
    prettierIgnore: readFileSync(join(outdir, ".prettierignore"), "utf8"),
    gitignore: readFileSync(join(outdir, ".gitignore"), "utf8"),
    attributes: readFileSync(join(outdir, ".gitattributes"), "utf8"),
  };
}

describe("workspace validation tasks", () => {
  const tasks = synthTasks();

  it("pins every test entrypoint without changing build environments", () => {
    const withVitest = synthTasks(["test/browser.test.ts"]);
    for (const manifest of [withVitest.root, withVitest.child]) {
      for (const [name, task] of Object.entries(manifest.tasks)) {
        if (name === "test" || name.startsWith("test:")) {
          assert.equal(task.env?.NODE_ENV, "test", name);
        }
      }
      for (const name of ["build", "compile", "package"]) {
        assert.equal(manifest.tasks[name]?.env?.NODE_ENV, undefined, name);
      }
    }
    assert.ok(withVitest.root.tasks["test:unit:vitest:1"]);
  });

  it("overrides an inherited production environment through the native task runner", () => {
    const outdir = mkdtempSync(join(tmpdir(), "test-environment-"));
    const project = new DBXToolsTypeScriptProject({
      name: "test-environment-fixture",
      outdir,
      defaultTagMixins: false,
    });
    project.testTask.reset();
    project.testTask.execArgs([
      process.execPath,
      "-e",
      'require("node:assert/strict").equal(process.env.NODE_ENV, "test")',
    ]);
    project.synth();
    const result = spawnSync(process.execPath, [require.resolve("projen/bin/projen"), "test"], {
      cwd: outdir,
      env: { ...process.env, NODE_ENV: "production" },
      encoding: "utf8",
    });
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  });

  // Package tests are type-checked in one `typecheck:tests` lane outside `compile`,
  // each with its own build-info file; a self-synthesized member's tests join only when theirs is
  // separate from the member's.
  it("type-checks package and member tests in a validation lane", () => {
    process.env.PROJEN_DISABLE_POST = "1";
    const outdir = mkdtempSync(join(tmpdir(), "workspace-test-configs-"));
    const json = (path: string, value: unknown) => {
      mkdirSync(join(outdir, path, ".."), { recursive: true });
      writeFileSync(join(outdir, path), JSON.stringify(value));
    };
    json("tooling/tsconfig.json", {
      compilerOptions: { tsBuildInfoFile: "../.tmp/a.tsbuildinfo" },
    });
    json("tooling/test/tsconfig.json", {
      extends: "../tsconfig.json",
      compilerOptions: { tsBuildInfoFile: "../../.tmp/b.tsbuildinfo" },
    });
    writeFileSync(join(outdir, "tooling/test/a.test.ts"), "export {};\n");
    json("shared-info/tsconfig.json", {
      compilerOptions: { tsBuildInfoFile: "../.tmp/c.tsbuildinfo" },
    });
    json("shared-info/test/tsconfig.json", { extends: "../tsconfig.json" });
    writeFileSync(join(outdir, "shared-info/test/a.test.ts"), "export {};\n");
    const root = new DBXToolsNodeProject({
      name: "workspace-test-configs-fixture",
      outdir,
      defaultTagMixins: false,
      extraWorkspaceMembers: ["tooling", "shared-info"],
    });
    for (const name of ["tested", "untested"]) {
      new DBXToolsTypeScriptProject({
        parent: root,
        outdir: `packages/${name}`,
        name: `@fixture/${name}`,
      });
    }
    mkdirSync(join(outdir, "packages/tested/test"), { recursive: true });
    writeFileSync(join(outdir, "packages/tested/test/a.test.ts"), "export {};\n");
    root.synth();

    const manifest = JSON.parse(
      readFileSync(join(outdir, ".projen/tasks.json"), "utf8"),
    ) as TaskManifest;
    assert.deepEqual(manifest.tasks.compile!.steps?.[0]?.execArgs, [
      "bunx",
      "tsc",
      "--build",
      "tsconfig.json",
      "packages/tested/tsconfig.json",
      "packages/untested/tsconfig.json",
      "tooling/tsconfig.json",
      "shared-info/tsconfig.json",
    ]);
    assert.deepEqual(manifest.tasks["typecheck:tests"]!.steps?.[0]?.execArgs, [
      "bunx",
      "tsc",
      "--build",
      "packages/tested/test/tsconfig.json",
      "tooling/test/tsconfig.json",
    ]);
    assert.match(manifest.tasks.test!.steps?.[0]?.exec ?? "", / typecheck:tests /);
    const testConfig = JSON.parse(
      readFileSync(join(outdir, "packages/tested/test/tsconfig.json"), "utf8").replace(
        /^\s*\/\/.*$/gm,
        "",
      ),
    ) as { compilerOptions: Record<string, unknown> };
    assert.equal(testConfig.compilerOptions.rootDir, null);
    assert.equal(
      testConfig.compilerOptions.tsBuildInfoFile,
      "../../../.tmp/tsbuildinfo/packages-tested-test.tsbuildinfo",
    );
  });

  // A Projen monorepo root gets empty compile/test tasks, so `bun run build`
  // validated nothing. Synthesis composes child TypeScript configs and stable test
  // paths directly into the root task graph.
  it("covers every workspace member from root compile and test", () => {
    assert.deepEqual(
      tasks.root.tasks.compile!.steps?.map((step) => step.execArgs),
      [["bunx", "tsc", "--build", "tsconfig.json", "packages/member/tsconfig.json"]],
    );
    const testCommand = tasks.root.tasks.test!.steps?.[0]?.exec ?? "";
    assert.deepEqual(tasks.root.tasks.test!.steps?.[0]?.shell, ["sh", "-c"]);
    assert.match(
      testCommand,
      /bun run --parallel --no-exit-on-error lint test:unit test:integration/,
    );
    assert.match(
      testCommand,
      /DBX_TOOLS_SEQUENTIAL_VALIDATION.*bun run --sequential --no-exit-on-error/,
    );
    const buildSteps = tasks.root.tasks.build!.steps ?? [];
    assert.deepEqual(buildSteps.map((step) => step.spawn).filter(Boolean), [
      "default",
      "pre-compile",
      "post-compile",
      "package",
    ]);
    assert.match(
      buildSteps.find((step) => step.exec)?.exec ?? "",
      /bun run --parallel --no-exit-on-error compile lint test:unit test:integration/,
    );
  });

  it("exposes focused, changed, unit, integration, and full test tiers", () => {
    for (const name of [
      "workspace:graph",
      "test:focused",
      "test:changed",
      "test:unit",
      "test:integration",
      "test:smoke",
      "test:all",
    ]) {
      assert.ok(tasks.root.tasks[name]);
    }
    assert.equal(tasks.root.tasks["test:focused"]?.steps?.[0]?.receiveArgs, true);
    assert.equal(tasks.root.tasks["test:changed"]?.steps?.[0]?.receiveArgs, true);
    assert.deepEqual(
      tasks.root.tasks["test:all"]?.steps?.map((step) => step.spawn),
      ["test:unit", "test:integration", "test:smoke", "py:test:all"],
    );
    const unitCommand = tasks.root.tasks["test:unit"]?.steps?.[0]?.exec ?? "";
    assert.deepEqual(tasks.root.tasks["test:unit"]?.steps?.[0]?.shell, ["sh", "-c"]);
    assert.match(unitCommand, /bun run --parallel --no-exit-on-error test:unit:bun/);
    const bunUnitCommand = tasks.root.tasks["test:unit:bun"]?.steps?.[0]?.exec ?? "";
    assert.deepEqual(tasks.root.tasks["test:unit:bun"]?.steps?.[0]?.shell, ["sh", "-c"]);
    assert.match(bunUnitCommand, /bun test \$parallel_args .*"test\/root\.test\.ts"/);
    assert.match(bunUnitCommand, /parallel_args='--parallel'/);
    assert.match(
      bunUnitCommand,
      /DBX_TOOLS_SEQUENTIAL_VALIDATION[^;]*; then parallel_args='--parallel=1'; fi/,
    );
    assert.match(bunUnitCommand, /--timings \.tmp\/bun-unit-test-timings\.json --update-timings/);
    assert.match(bunUnitCommand, /\[ -z "\$\{CI:-\}" \]/);
    for (const tier of ["integration", "smoke"]) {
      const command = tasks.root.tasks[`test:${tier}:bun`]?.steps?.[0]?.exec ?? "";
      assert.ok(command.includes(`test/root.${tier}.test.ts`));
      assert.doesNotMatch(bunUnitCommand, new RegExp(`root\\.${tier}\\.test`));
    }
  });

  it("partitions native Vitest and package runners while keeping smoke explicit", () => {
    const manifest = synthTasks(["test/browser.test.ts", "test/server.smoke.test.ts"]);
    assert.deepEqual(manifest.root.tasks["test:unit:vitest:1"]!.steps?.[0]?.execArgs?.slice(-1), [
      "test/browser.test.ts",
    ]);
    assert.deepEqual(manifest.root.tasks["test:smoke:vitest:1"]!.steps?.[0]?.execArgs?.slice(-1), [
      "test/server.smoke.test.ts",
    ]);
    assert.deepEqual(manifest.child.tasks["test:unit"]!.steps?.[0]?.execArgs?.slice(-1), [
      "test/browser.test.ts",
    ]);
    assert.deepEqual(manifest.child.tasks["test:smoke"]!.steps?.[0]?.execArgs?.slice(-1), [
      "test/server.smoke.test.ts",
    ]);
    for (const name of ["test", "build"]) {
      assert.doesNotMatch(
        manifest.root.tasks[name]!.steps?.find((step) => step.exec)?.exec ?? "",
        /test:smoke/,
      );
    }
    assert.deepEqual(
      manifest.root.tasks["test:all"]!.steps?.map((step) => step.spawn),
      ["test:unit", "test:integration", "test:smoke", "py:test:all"],
    );
  });

  it("protects every generated Bun correctness invocation from orphaned descendants", () => {
    for (const manifest of [tasks.root, tasks.child]) {
      for (const task of Object.values(manifest.tasks)) {
        for (const step of task.steps ?? []) {
          if (step.execArgs?.[0] === "bun" && step.execArgs[1] === "test") {
            assert.ok(step.execArgs.includes("--no-orphans"));
            assert.ok(step.execArgs.includes("--timeout=0"));
          }
          for (const command of step.exec?.match(/bun test\b[^;]*/g) ?? []) {
            assert.match(command, /--no-orphans\b/);
            assert.match(command, /--timeout=0\b/);
          }
        }
      }
    }
    const unit = tasks.root.tasks["test:unit:bun"]?.steps?.[0]?.exec ?? "";
    assert.equal(unit.match(/bun test\b/g)?.length, 2, "parallel and serial commands covered");
  });

  it("checks lint without mutating and exposes fixes explicitly", () => {
    const lintStep = tasks.root.tasks.lint!.steps?.[0];
    const fixStep = tasks.root.tasks["lint:fix"]!.steps?.[0];
    const lintCommand = lintStep?.exec ?? (lintStep?.execArgs ?? []).join(" ");
    const fixCommand = fixStep?.exec ?? (fixStep?.execArgs ?? []).join(" ");
    assert.doesNotMatch(lintCommand, /--fix/);
    assert.match(lintCommand, /\bpackages\b/);
    assert.match(lintCommand, /\btooling$/);
    assert.doesNotMatch(lintCommand, /\bprojen\b/);
    assert.equal(fixCommand, "bun run lint -- --fix");
  });

  it("forwards sync flags to the focused sync task", () => {
    assert.deepEqual(tasks.root.tasks.sync!.steps, [
      {
        execArgs: ["bun", "node_modules/@dbx-tools/projen/tasks/sync.ts"],
        receiveArgs: true,
      },
    ]);
  });

  // Routine root tasks compose deterministic lanes directly and must not re-enter themselves.
  it("cannot recurse into the root task that delegates", () => {
    for (const task of [tasks.root.tasks.compile, tasks.root.tasks.test]) {
      for (const step of task!.steps ?? []) {
        assert.notEqual(step.spawn, "compile");
        assert.notEqual(step.spawn, "test");
        assert.equal(step.cwd, undefined);
      }
    }
  });

  // Members outside the scanned package roots (the engine's own `projen/` dir)
  // are workspace members too, so the filter must be all that is needed - no
  // per-member step, and no member list baked into the task.
  it("needs no per-member step for a standalone workspace member", () => {
    const steps = [
      ...(tasks.root.tasks.compile!.steps ?? []),
      ...(tasks.root.tasks.test!.steps ?? []),
    ];
    assert.equal(
      steps.some((step) => step.exec?.includes("tooling") || step.cwd === "tooling"),
      false,
    );
  });

  it("removes the watcher-only dependency and tracks generated extra-member barrels", () => {
    assert.equal(tasks.packageJson.devDependencies?.concurrently, undefined);
    assert.match(tasks.prettierIgnore, /^tooling\/index\*\.ts$/m);
    assert.match(tasks.prettierIgnore, /^packages\/member\/index\*\.ts$/m);
    assert.match(tasks.attributes, /^\/tooling\/index\*\.ts linguist-generated$/m);
  });

  it("ignores local lockfiles except the registry-neutral root bun.lock", () => {
    assert.match(tasks.gitignore, /^\*\*\/\*\.lock$/m);
    assert.match(tasks.gitignore, /^!\/bun\.lock$/m);
    assert.match(tasks.gitignore, /^\.npmrc$/m);
    assert.match(tasks.gitignore, /^!\*\*\/src\/lib\/\*\*$/m);
    assert.match(tasks.prettierIgnore, /^\*\*\/\*\.lock$/m);
  });

  // A root build is validation, not a release artifact fan-out. A child build is
  // intentionally more flexible: run it directly and projen performs the full
  // compile/test/pack lifecycle for that one package. Reviewed release preparation
  // owns the workspace-wide validation and publication preflight.
  it("omits root packing but keeps per-package builds complete", () => {
    assert.deepEqual(tasks.root.tasks.package?.steps ?? [], []);

    const childPackageCommands = (tasks.child.tasks.package?.steps ?? []).map(
      (step) => step.exec ?? (step.execArgs ?? []).join(" "),
    );
    const pack = childPackageCommands.find((command) => /\b(npm|pnpm|bun) pack\b/.test(command));
    assert.ok(pack);
    assert.match(pack, /--ignore-scripts/);
  });

  it("does not swallow package test failures", () => {
    assert.deepEqual(tasks.child.tasks.test!.steps, [
      { spawn: "test:unit" },
      { spawn: "test:integration" },
    ]);
  });

  it("registers only executable engine task entrypoints", () => {
    const packagePrefix = "node_modules/@dbx-tools/projen/";
    const engineRoot = join(import.meta.dirname, "..");
    for (const task of Object.values(tasks.root.tasks)) {
      for (const step of task.steps ?? []) {
        const entrypoint = step.execArgs?.find((argument) => argument.startsWith(packagePrefix));
        if (!entrypoint) continue;
        const sourcePath = join(engineRoot, entrypoint.slice(packagePrefix.length));
        assert.equal(existsSync(sourcePath), true, `missing task entrypoint ${sourcePath}`);
      }
    }
  });
});
