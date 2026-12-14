import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { afterEach, it } from "node:test";

import { withMaterializedWorkspaceManifests } from "../src/workspace-manifest.ts";
import { workspacePrepackCompileCommand } from "../src/workspace-prepack.ts";
import { vendorWorkspaceDependencies } from "../src/workspace-vendor.ts";

const fixtures: string[] = [];

afterEach(() => {
  for (const fixture of fixtures.splice(0)) rmSync(fixture, { recursive: true, force: true });
});

function fixture(): { root: string; stage: string } {
  const root = mkdtempSync(join(tmpdir(), "workspace-vendor-source-"));
  const stage = mkdtempSync(join(tmpdir(), "workspace-vendor-stage-"));
  fixtures.push(root, stage);
  for (const member of ["app", "shared", "core"]) {
    mkdirSync(join(root, "packages", member), { recursive: true });
    writeFileSync(join(root, "packages", member, "index.ts"), `export const name = "${member}";\n`);
  }
  writeFileSync(
    join(root, "package.json"),
    `${JSON.stringify(
      {
        private: true,
        version: "1.2.3",
        workspaces: ["packages/app", "packages/shared", "packages/core"],
      },
      null,
      2,
    )}\n`,
  );
  writeFileSync(
    join(root, "pnpm-workspace.yaml"),
    'packages:\n  - "packages/app"\n  - "packages/shared"\n  - "packages/core"\n',
  );
  writeFileSync(
    join(root, "packages/app/package.json"),
    `${JSON.stringify({
      name: "@fixture/app",
      version: "1.2.3",
      dependencies: { "@fixture/shared": "workspace:^" },
    })}\n`,
  );
  writeFileSync(
    join(root, "packages/shared/package.json"),
    `${JSON.stringify({
      name: "@fixture/shared",
      version: "1.2.3",
      dependencies: { "@fixture/core": "workspace:^" },
    })}\n`,
  );
  writeFileSync(
    join(root, "packages/core/package.json"),
    `${JSON.stringify({ name: "@fixture/core", version: "1.2.3" })}\n`,
  );
  cpSync(root, stage, { recursive: true });
  return { root, stage };
}

it("vendors the transitive runtime closure when the application uses workspace protocols", async () => {
  const { root, stage } = fixture();
  let packages: readonly string[] = [];
  await withMaterializedWorkspaceManifests(stage, async () => {
    const result = vendorWorkspaceDependencies(root, stage, "packages/app");
    packages = result.packages;
    const manifest = JSON.parse(readFileSync(join(stage, "packages/app/package.json"), "utf8")) as {
      dependencies: Record<string, string>;
      overrides: Record<string, string>;
    };
    assert.match(
      manifest.dependencies["@fixture/shared"]!,
      /^file:\.\/vendor\/npm\/.+-[0-9a-f]{16}\.tgz$/,
    );
    assert.match(
      manifest.dependencies["@fixture/core"]!,
      /^file:\.\/vendor\/npm\/.+-[0-9a-f]{16}\.tgz$/,
    );
    assert.equal(manifest.overrides["@fixture/shared"], "$@fixture/shared");
    assert.equal(manifest.overrides["@fixture/core"], "$@fixture/core");
    assert.equal(
      readdirSync(join(stage, "packages/app/vendor/npm")).filter((file) => file.endsWith(".tgz"))
        .length,
      2,
    );
    assert.match(
      readFileSync(join(stage, "packages/app/.gitignore"), "utf8"),
      /!\/vendor\/npm\/\*\.tgz/,
    );
    const installed = spawnSync(
      "npm",
      ["install", "--ignore-scripts", "--package-lock=false", "--offline"],
      {
        cwd: join(stage, "packages/app"),
        encoding: "utf8",
        env: { ...process.env, npm_config_cache: join(stage, ".npm-cache") },
      },
    );
    assert.equal(installed.status, 0, installed.stderr);
    assert.equal(existsSync(join(stage, "packages/app/node_modules/@fixture/core")), true);
    assert.equal(existsSync(join(stage, "packages/app/node_modules/@fixture/shared")), true);
  });

  assert.deepEqual(packages, ["@fixture/core", "@fixture/shared"]);
  assert.equal(existsSync(join(root, "packages/app/vendor")), false);
  assert.equal(
    JSON.parse(readFileSync(join(root, "packages/app/package.json"), "utf8")).dependencies[
      "@fixture/shared"
    ],
    "workspace:^",
  );
});

it("does not create vendor output without workspace protocol dependencies", async () => {
  const { root, stage } = fixture();
  const sourceManifest = join(root, "packages/app/package.json");
  const stageManifest = join(stage, "packages/app/package.json");
  const manifest = {
    name: "@fixture/app",
    version: "1.2.3",
    dependencies: {},
  };
  writeFileSync(sourceManifest, `${JSON.stringify(manifest)}\n`);
  writeFileSync(stageManifest, `${JSON.stringify(manifest)}\n`);

  await withMaterializedWorkspaceManifests(stage, async () => {
    const result = vendorWorkspaceDependencies(root, stage, "packages/app");
    assert.deepEqual(result, { archives: [], packages: [] });
  });
  assert.equal(existsSync(join(stage, "packages/app/vendor")), false);
});

it("changes the archive identity when unpublished package content changes", async () => {
  const { root, stage } = fixture();
  const first = vendorWorkspaceDependencies(root, stage, "packages/app");
  const firstShared = first.archives.find((archive) => archive.includes("fixture-shared"));
  assert.ok(firstShared);

  writeFileSync(join(root, "packages/shared/index.ts"), 'export const name = "shared-updated";\n');
  const updatedStage = mkdtempSync(join(tmpdir(), "workspace-vendor-stage-updated-"));
  fixtures.push(updatedStage);
  cpSync(root, updatedStage, { recursive: true });
  const second = vendorWorkspaceDependencies(root, updatedStage, "packages/app");
  const secondShared = second.archives.find((archive) => archive.includes("fixture-shared"));
  assert.ok(secondShared);

  assert.notEqual(basename(firstShared), basename(secondShared));
});

it("runs one root compile and every native prepack before archiving runtime dependencies", () => {
  const { root, stage } = fixture();
  const names = { core: "@fixture/z-core", shared: "@fixture/a-shared" };
  writeFileSync(
    join(root, "compile.mjs"),
    [
      'import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";',
      'const countFile = "root-compile-count.txt";',
      'const count = existsSync(countFile) ? Number(readFileSync(countFile, "utf8")) : 0;',
      "writeFileSync(countFile, String(count + 1));",
      'for (const member of ["core", "shared"]) {',
      "  const directory = `packages/${member}`;",
      "  mkdirSync(`${directory}/lib`, { recursive: true });",
      '  writeFileSync(`${directory}/lib/index.js`, readFileSync(`${directory}/index.ts`, "utf8"));',
      "}",
      "",
    ].join("\n"),
  );
  for (const member of ["core", "shared"] as const) {
    const directory = join(root, "packages", member);
    const manifestPath = join(directory, "package.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    const assertSourceEntrypoint =
      'bun -e \'if ((await Bun.file("package.json").json()).main !== "./index.ts") process.exit(1)\'';
    const assertDependencyCompiled =
      'bun -e \'if (!(await Bun.file("../core/lib/index.js").text()).includes("core-current")) process.exit(1)\'';
    writeFileSync(
      manifestPath,
      JSON.stringify({
        ...manifest,
        name: names[member],
        ...(member === "shared" ? { dependencies: { [names.core]: "workspace:*" } } : {}),
        main: "./index.ts",
        publishConfig: { main: "./lib/index.js" },
        scripts: {
          compile: 'bun -e "process.exit(9)"',
          prepack: [
            assertSourceEntrypoint,
            ...(member === "shared" ? [assertDependencyCompiled] : []),
            workspacePrepackCompileCommand(),
            `bun -e 'await Bun.write("../../prepack-${member}.txt", "ran")'`,
          ].join(" && "),
        },
      }),
    );
    mkdirSync(join(directory, "lib"), { recursive: true });
    writeFileSync(join(directory, "lib/index.js"), 'export const name = "stale";\n');
    writeFileSync(join(directory, "index.ts"), `export const name = "${member}-current";\n`);
  }
  for (const workspace of [root, stage]) {
    const appManifest = join(workspace, "packages/app/package.json");
    const manifest = JSON.parse(readFileSync(appManifest, "utf8"));
    writeFileSync(
      appManifest,
      JSON.stringify({
        ...manifest,
        dependencies: { [names.shared]: "workspace:*" },
        scripts: { prepack: 'bun -e "process.exit(1)"' },
      }),
    );
  }
  const rootManifest = join(root, "package.json");
  const manifest = JSON.parse(readFileSync(rootManifest, "utf8"));
  writeFileSync(
    rootManifest,
    JSON.stringify({
      ...manifest,
      scripts: {
        compile: "bun compile.mjs",
        prepack: 'bun -e "process.exit(1)"',
      },
    }),
  );

  const result = vendorWorkspaceDependencies(root, stage, "packages/app");

  assert.equal(readFileSync(join(root, "root-compile-count.txt"), "utf8"), "1");
  assert.equal(readFileSync(join(root, "prepack-core.txt"), "utf8"), "ran");
  assert.equal(readFileSync(join(root, "prepack-shared.txt"), "utf8"), "ran");
  for (const member of ["core", "shared"] as const) {
    const archiveName = names[member].replace(/^@/, "").replace("/", "-");
    const reference = result.archives.find((path) => path.includes(`${archiveName}-`));
    assert.ok(reference);
    const archive = join(stage, "packages/app", reference.replace(/^file:/, ""));
    const compiled = spawnSync("tar", ["-xzOf", archive, "package/lib/index.js"], {
      encoding: "utf8",
    });
    assert.equal(compiled.status, 0, compiled.stderr);
    assert.match(compiled.stdout, new RegExp(`${member}-current`));
    assert.doesNotMatch(compiled.stdout, /stale/);
    const source = JSON.parse(readFileSync(join(root, "packages", member, "package.json"), "utf8"));
    assert.equal(source.main, "./index.ts");
    const packed = spawnSync("tar", ["-xzOf", archive, "package/package.json"], {
      encoding: "utf8",
    });
    assert.equal(packed.status, 0, packed.stderr);
    assert.equal(JSON.parse(packed.stdout).main, "./lib/index.js");
  }
});

it("does not pack any dependency when a native prepack script fails", () => {
  const { root, stage } = fixture();
  const manifestPath = join(root, "packages/shared/package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  writeFileSync(
    manifestPath,
    JSON.stringify({ ...manifest, scripts: { prepack: 'bun -e "process.exit(7)"' } }),
  );
  const stagedManifest = readFileSync(join(stage, "packages/app/package.json"), "utf8");

  assert.throws(() => vendorWorkspaceDependencies(root, stage, "packages/app"), /failed/);

  assert.equal(existsSync(join(stage, "packages/app/vendor")), false);
  assert.equal(readFileSync(join(stage, "packages/app/package.json"), "utf8"), stagedManifest);
});
