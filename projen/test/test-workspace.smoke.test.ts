import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  BUN_CORRECTNESS_ARGS,
  workspaceTestTier,
  runWorkspaceTests,
  VITEST_CORRECTNESS_ARGS,
  workspaceGraph,
} from "../src/workspace-validation.ts";

const fixtures: string[] = [];

afterEach(() => {
  for (const root of fixtures.splice(0)) rmSync(root, { recursive: true, force: true });
});

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), "workspace-tests-"));
  fixtures.push(root);
  return root;
}

function writeWorkspace(root: string, members: readonly string[]): void {
  writeFileSync(
    join(root, "pnpm-workspace.yaml"),
    `packages:\n${members.map((member) => `  - ${JSON.stringify(member)}`).join("\n")}\n`,
  );
}

it("isolates process-global authentication and fetch state between selected files", async () => {
  const root = fixture();
  const files = ["first.test.ts", "second.test.ts"].map((name) => join(root, name));
  for (const file of files) {
    writeFileSync(
      file,
      [
        'import assert from "node:assert/strict";',
        'import { it } from "node:test";',
        'it("has its own global state", () => {',
        '  const key = Symbol.for("workspace-auth-isolation-fixture");',
        "  assert.equal(globalThis[key], undefined);",
        "  globalThis[key] = globalThis.fetch;",
        "});",
      ].join("\n"),
    );
  }
  await runWorkspaceTests(root, files);
});

it("keeps explicitly named live smoke tests out of the unit tier", () => {
  assert.equal(workspaceTestTier("projen/test/dev-watch-loop.smoke.test.ts"), "smoke");
  assert.equal(workspaceTestTier("packages/service/test/host.smoke.test.ts"), "smoke");
  assert.equal(workspaceTestTier("packages/service/test/control.test.ts"), "unit");
});

for (const sequential of ["0", "1"]) {
  it(`protects selected Bun runners with sequential validation=${sequential}`, async () => {
    const root = fixture();
    const bin = join(root, "bin");
    const output = join(root, "bun-args.json");
    const file = join(root, "selected.test.ts");
    mkdirSync(bin);
    writeFileSync(file, 'throw new Error("must run through the argument probe");');
    const executable = join(bin, "bun");
    writeFileSync(
      executable,
      `#!${process.execPath}\nimport { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(output)}, JSON.stringify(process.argv.slice(2)));\n`,
    );
    chmodSync(executable, 0o755);
    const previousPath = process.env.PATH;
    const previousSequential = process.env.DBX_TOOLS_SEQUENTIAL_VALIDATION;
    process.env.PATH = `${bin}${delimiter}${previousPath ?? ""}`;
    process.env.DBX_TOOLS_SEQUENTIAL_VALIDATION = sequential;
    try {
      await runWorkspaceTests(root, [file]);
      const args: unknown = JSON.parse(readFileSync(output, "utf8"));
      assert.deepEqual(args, ["test", ...BUN_CORRECTNESS_ARGS, "selected.test.ts"]);
      assert.ok(BUN_CORRECTNESS_ARGS.includes("--no-orphans"));
    } finally {
      if (previousPath === undefined) delete process.env.PATH;
      else process.env.PATH = previousPath;
      if (previousSequential === undefined) delete process.env.DBX_TOOLS_SEQUENTIAL_VALIDATION;
      else process.env.DBX_TOOLS_SEQUENTIAL_VALIDATION = previousSequential;
    }
  });
}

it("uses the generated native Vitest runner for only the selected files", async () => {
  const root = fixture();
  const bin = join(root, "bin");
  const directory = join(root, "packages/member");
  const selectedFile = "test/selected.smoke.test.ts";
  const output = join(root, "vitest-args.json");
  mkdirSync(bin);
  mkdirSync(join(root, ".projen"));
  mkdirSync(join(directory, "test"), { recursive: true });
  writeFileSync(join(directory, selectedFile), 'throw new Error("must not run under Bun");');
  writeFileSync(join(directory, "test/unselected.test.ts"), 'throw new Error("not selected");');
  const executable = join(bin, "bunx");
  writeFileSync(
    executable,
    `#!${process.execPath}\nimport { writeFileSync } from "node:fs";\nwriteFileSync(${JSON.stringify(output)}, JSON.stringify(process.argv.slice(2)));\n`,
  );
  chmodSync(executable, 0o755);
  writeFileSync(
    join(root, ".projen/tasks.json"),
    JSON.stringify({
      tasks: {
        "test:smoke:vitest:1": {
          steps: [
            {
              cwd: "packages/member",
              execArgs: [
                "bunx",
                "vitest",
                "run",
                ...VITEST_CORRECTNESS_ARGS,
                "--pool=threads",
                selectedFile,
                "test/unselected.test.ts",
              ],
            },
          ],
        },
      },
    }),
  );
  const previous = process.env.PATH;
  process.env.PATH = `${bin}${delimiter}${previous ?? ""}`;
  try {
    await runWorkspaceTests(root, [join(directory, selectedFile)]);
    assert.deepEqual(JSON.parse(readFileSync(output, "utf8")), [
      "vitest",
      "run",
      ...VITEST_CORRECTNESS_ARGS,
      "--pool=threads",
      selectedFile,
    ]);
  } finally {
    if (previous === undefined) delete process.env.PATH;
    else process.env.PATH = previous;
  }
});

it("builds workspace and reverse dependency edges from manifests", () => {
  const root = fixture();
  const members = ["packages/core", "packages/feature", "packages/app"];
  writeFileSync(join(root, "package.json"), JSON.stringify({ workspaces: ["packages/ignored"] }));
  writeWorkspace(root, members);
  for (const member of members) mkdirSync(join(root, member), { recursive: true });
  writeFileSync(join(root, members[0]!, "package.json"), JSON.stringify({ name: "@fixture/core" }));
  writeFileSync(
    join(root, members[1]!, "package.json"),
    JSON.stringify({
      name: "@fixture/feature",
      dependencies: { "@fixture/core": "workspace:^" },
    }),
  );
  writeFileSync(
    join(root, members[2]!, "package.json"),
    JSON.stringify({
      name: "@fixture/app",
      devDependencies: { "@fixture/feature": "workspace:^" },
    }),
  );

  assert.deepEqual(workspaceGraph(root), {
    packages: [
      {
        name: "@fixture/app",
        path: "packages/app",
        dependencies: ["@fixture/feature"],
        reverseDependencies: [],
      },
      {
        name: "@fixture/core",
        path: "packages/core",
        dependencies: [],
        reverseDependencies: ["@fixture/feature"],
      },
      {
        name: "@fixture/feature",
        path: "packages/feature",
        dependencies: ["@fixture/core"],
        reverseDependencies: ["@fixture/app"],
      },
    ],
  });
});

it("skips unreadable recorded manifests without changing valid graph edges", () => {
  const root = fixture();
  writeWorkspace(root, ["packages/missing", "packages/malformed", "packages/valid"]);
  mkdirSync(join(root, "packages/malformed"), { recursive: true });
  writeFileSync(join(root, "packages/malformed/package.json"), "{");
  mkdirSync(join(root, "packages/valid"), { recursive: true });
  writeFileSync(
    join(root, "packages/valid/package.json"),
    JSON.stringify({ name: "@fixture/valid" }),
  );

  assert.deepEqual(workspaceGraph(root), {
    packages: [
      {
        name: "@fixture/valid",
        path: "packages/valid",
        dependencies: [],
        reverseDependencies: [],
      },
    ],
  });
});

for (const mode of ["changed"]) {
  it(`runs JavaScript documentation tests in ${mode} mode and skips dependency tests`, () => {
    const root = fixture();
    mkdirSync(join(root, ".projen"));
    mkdirSync(join(root, "test"));
    mkdirSync(join(root, "scripts"));
    mkdirSync(join(root, "docs/scripts/node_modules/dependency"), { recursive: true });
    writeFileSync(join(root, "package.json"), JSON.stringify({ workspaces: ["packages/ignored"] }));
    writeWorkspace(root, []);
    writeFileSync(
      join(root, "test/root.test.ts"),
      'import { writeFileSync } from "node:fs";\nimport { it } from "node:test";\nit("runs root tests", () => writeFileSync("root-test-ran", "yes"));\n',
    );
    writeFileSync(
      join(root, "scripts/script.test.ts"),
      'import { writeFileSync } from "node:fs";\nimport { it } from "node:test";\nit("runs script tests", () => writeFileSync("script-test-ran", "yes"));\n',
    );
    writeFileSync(
      join(root, "docs/scripts/example.test.mjs"),
      'import { writeFileSync } from "node:fs";\nimport { it } from "node:test";\nit("runs docs", () => writeFileSync("docs-ran", "yes"));\n',
    );
    writeFileSync(
      join(root, "docs/scripts/node_modules/dependency/example.test.ts"),
      'throw new Error("dependency tests must not run");\n',
    );
    const init = spawnSync("git", ["init", "--quiet"], { cwd: root, encoding: "utf8" });
    assert.equal(init.status, 0, init.stderr);
    const add = spawnSync("git", ["add", "package.json", "docs/scripts/example.test.mjs"], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(add.status, 0, add.stderr);
    const commit = spawnSync(
      "git",
      [
        "-c",
        "user.name=Fixture",
        "-c",
        "user.email=fixture@example.com",
        "commit",
        "--quiet",
        "-m",
        "fixture",
      ],
      { cwd: root, encoding: "utf8" },
    );
    assert.equal(commit.status, 0, commit.stderr);
    writeFileSync(join(root, "docs/scripts/helper.mjs"), "export const changed = true;\n");
    const stage = spawnSync("git", ["add", "docs/scripts/helper.mjs"], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(stage.status, 0, stage.stderr);
    const result = spawnSync(
      process.execPath,
      [fileURLToPath(new URL("../tasks/test-workspace.ts", import.meta.url)), mode, "--root", root],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
    assert.equal(readFileSync(join(root, "docs-ran"), "utf8"), "yes");
    assert.equal(readFileSync(join(root, "root-test-ran"), "utf8"), "yes");
    assert.equal(readFileSync(join(root, "script-test-ran"), "utf8"), "yes");
  });
}
