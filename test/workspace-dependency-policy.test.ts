import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { projectJs } from "@dbx-tools/projen";
import { applyPackageSpecs } from "../projenrc/package-spec.ts";
import { NODE_PACKAGE_SPECS } from "../projenrc/packages/node.ts";
import { configureLint } from "../projenrc/lint.ts";
import { configureTasks } from "../projenrc/tasks.ts";

it("lints every workspace root and the repository tooling in one Oxlint run", () => {
  const outdir = mkdtempSync(join(tmpdir(), "lint-groups-"));
  const previous = process.env.PROJEN_DISABLE_POST;
  process.env.PROJEN_DISABLE_POST = "1";
  try {
    const root = new projectJs.DBXToolsNodeProject({
      name: "lint-groups-fixture",
      outdir,
      packageRoots: ["packages/js"],
      defaultTagMixins: false,
    });
    for (const name of ["first", "second"]) {
      new projectJs.DBXToolsTypeScriptProject({
        parent: root,
        name,
        outdir: `packages/js/node/${name}`,
        defaultTagMixins: false,
      });
    }
    configureLint(root);
    root.synth();
    const manifest = JSON.parse(readFileSync(join(outdir, ".projen/tasks.json"), "utf8")) as {
      tasks: Record<string, { steps?: Array<{ execArgs?: string[]; receiveArgs?: boolean }> }>;
    };
    const steps = manifest.tasks.lint?.steps ?? [];
    assert.equal(steps.length, 1);
    assert.deepEqual(steps[0]?.execArgs, [
      "oxlint",
      "packages/js",
      ".projenrc.ts",
      "projenrc",
      "test",
    ]);
    assert.equal(steps[0]?.receiveArgs, true);
  } finally {
    if (previous === undefined) delete process.env.PROJEN_DISABLE_POST;
    else process.env.PROJEN_DISABLE_POST = previous;
    rmSync(outdir, { recursive: true, force: true });
  }
});

it("uses the detector's native hard gate rather than a reporting-only review", () => {
  const outdir = mkdtempSync(join(tmpdir(), "quality-gate-"));
  const previous = process.env.PROJEN_DISABLE_POST;
  process.env.PROJEN_DISABLE_POST = "1";
  try {
    const root = new projectJs.DBXToolsNodeProject({
      name: "quality-gate-fixture",
      outdir,
      defaultTagMixins: false,
    });
    configureTasks(root);
    root.synth();
    assert.equal(
      JSON.parse(readFileSync(join(outdir, "package.json"), "utf8")).scripts["slop:review"],
      "slop-detector scan . --project --format json --config .slopconfig.yaml --ci-mode hard --ci-report",
    );
  } finally {
    if (previous === undefined) delete process.env.PROJEN_DISABLE_POST;
    else process.env.PROJEN_DISABLE_POST = previous;
    rmSync(outdir, { recursive: true, force: true });
  }
});

const DEPENDENCY_FIELDS = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;

interface PackageManifest {
  readonly name?: string;
  readonly private?: boolean;
  readonly workspaces?: readonly string[];
  readonly repository?: string | { readonly url?: string };
  readonly publishConfig?: { readonly access?: string };
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
}

/** Deliberate external `@dbx-tools/*` dependencies, keyed by package, field, and dependency. */
const INTERNAL_DEPENDENCY_EXCEPTIONS = new Map<string, string>([
  [
    "@dbx-tools/appkit-slides:dependencies:@dbx-tools/slides",
    "The native slides runtime is released from the separate dbx-slides repository.",
  ],
  [
    "@dbx-tools/demo:dependencies:@dbx-tools/slides",
    "The local deck command starts the slides runtime, which is released separately.",
  ],
  [
    "@dbx-tools/appkit-generator:dependencies:@dbx-tools/dbx-model-catalog",
    "The public model catalog is released from the separate dbx-model-catalog repository.",
  ],
  [
    "@dbx-tools/appkit-mastra:dependencies:@dbx-tools/dbx-model-catalog",
    "The public model catalog is released from the separate dbx-model-catalog repository.",
  ],
  [
    "@dbx-tools/appkit-model-gateway:dependencies:@dbx-tools/dbx-model-catalog",
    "The public model catalog is released from the separate dbx-model-catalog repository.",
  ],
  [
    "@dbx-tools/appkit-web-search:dependencies:@dbx-tools/dbx-model-catalog",
    "The public model catalog is released from the separate dbx-model-catalog repository.",
  ],
  [
    "@dbx-tools/model:dependencies:@dbx-tools/dbx-model-catalog",
    "The public model catalog is released from the separate dbx-model-catalog repository.",
  ],
  [
    "@dbx-tools/opencode-ai-decide:devDependencies:@dbx-tools/dbx-model-catalog",
    "Routing tests consume the public model catalog released from the separate dbx-model-catalog repository.",
  ],
  [
    "@dbx-tools/opencode-model-provider:dependencies:@dbx-tools/dbx-model-catalog",
    "The public model catalog is released from the separate dbx-model-catalog repository.",
  ],
  [
    "@dbx-tools/search:dependencies:@dbx-tools/dbx-model-catalog",
    "The public model catalog is released from the separate dbx-model-catalog repository.",
  ],
  [
    "@dbx-tools/shared-mastra:dependencies:@dbx-tools/dbx-model-catalog",
    "The public model catalog is released from the separate dbx-model-catalog repository.",
  ],
  [
    "@dbx-tools/shared-model-gateway:dependencies:@dbx-tools/dbx-model-catalog",
    "The public model catalog is released from the separate dbx-model-catalog repository.",
  ],
  [
    "@dbx-tools/shared-model:dependencies:@dbx-tools/dbx-model-catalog",
    "The public model catalog is released from the separate dbx-model-catalog repository.",
  ],
]);

function readManifest(path: string): PackageManifest {
  return JSON.parse(readFileSync(path, "utf8")) as PackageManifest;
}

const REPOSITORY_URL = "git+https://github.com/reggie-db/dbx-tools.git";

it("declares public access for every publishable scoped package", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const rootManifest = readManifest(resolve(root, "package.json"));
  for (const workspace of rootManifest.workspaces ?? []) {
    const manifest = readManifest(resolve(root, workspace, "package.json"));
    if (manifest.private === true || !manifest.name?.startsWith("@")) continue;
    assert.equal(
      manifest.publishConfig?.access,
      "public",
      `${manifest.name} must declare publishConfig.access=public for first publication with provenance`,
    );
  }
});

it("declares the release repository for every publishable scoped package", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const rootManifest = readManifest(resolve(root, "package.json"));
  for (const workspace of rootManifest.workspaces ?? []) {
    const manifest = readManifest(resolve(root, workspace, "package.json"));
    if (manifest.private === true || !manifest.name?.startsWith("@")) continue;
    const repository =
      typeof manifest.repository === "string" ? manifest.repository : manifest.repository?.url;
    assert.equal(
      repository,
      REPOSITORY_URL,
      `${manifest.name} must declare the release repository for npm provenance`,
    );
  }
});

it("uses exact workspace versions for every internal dependency", () => {
  const root = fileURLToPath(new URL("..", import.meta.url));
  const rootManifest = readManifest(resolve(root, "package.json"));
  const manifests = [
    [".", rootManifest] as const,
    ...(rootManifest.workspaces ?? []).map(
      (workspace) => [workspace, readManifest(resolve(root, workspace, "package.json"))] as const,
    ),
  ];
  const usedExceptions = new Set<string>();

  for (const [workspace, manifest] of manifests) {
    for (const field of DEPENDENCY_FIELDS) {
      for (const [dependency, version] of Object.entries(manifest[field] ?? {})) {
        if (!dependency.startsWith("@dbx-tools/")) continue;
        const key = `${manifest.name ?? workspace}:${field}:${dependency}`;
        if (INTERNAL_DEPENDENCY_EXCEPTIONS.has(key)) {
          usedExceptions.add(key);
          continue;
        }
        assert.equal(version, "workspace:*", `${key} must use workspace:*`);
      }
    }
  }

  assert.deepEqual(
    [...usedExceptions].sort(),
    [...INTERNAL_DEPENDENCY_EXCEPTIONS.keys()].sort(),
    "internal dependency exception entries must match a generated manifest dependency",
  );
});

it("keeps supported Vite peers separate from catalog-backed development aliases", () => {
  const specs = NODE_PACKAGE_SPECS.filter((spec) =>
    ["dev", "appkit", "appkit-tunnel"].includes(spec.identifier),
  );
  assert.equal(specs.length, 3);
  process.env.PROJEN_DISABLE_POST = "1";
  const outdir = mkdtempSync(join(tmpdir(), "vite-peer-"));
  try {
    const root = new projectJs.DBXToolsNodeProject({
      name: "@fixture/root",
      scope: "fixture",
      outdir,
      defaultTagMixins: false,
    });
    for (const spec of specs) {
      new projectJs.DBXToolsTypeScriptProject({
        parent: root,
        outdir: `packages/${spec.identifier}`,
        name: `@fixture/${spec.identifier}`,
        tags: ["node"],
      });
    }
    applyPackageSpecs(
      root,
      specs.map((spec) => ({
        identifier: spec.identifier,
        optionalPeers: spec.optionalPeers,
        devCatalogDeps: spec.devCatalogDeps?.filter((name) => name === "vite"),
      })),
    );
    root.synth();
    for (const spec of specs) {
      const manifest = JSON.parse(
        readFileSync(join(outdir, "packages", spec.identifier, "package.json"), "utf8"),
      );
      assert.equal(manifest.peerDependencies.vite, "^7.0.0 || ^8.0.0");
      assert.equal(manifest.peerDependenciesMeta.vite.optional, true);
      assert.equal(manifest.devDependencies.vite, "catalog:");
      assert.equal(manifest.dependencies?.vite, undefined);
    }
  } finally {
    rmSync(outdir, { recursive: true, force: true });
  }
});

it("registers every UI package's classes with the demo's Tailwind build", () => {
  const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
  const styles = readFileSync(join(root, "packages/demo/client/src/index.css"), "utf8");
  // Tailwind skips installed packages, so a UI package without this import renders unsized.
  for (const directory of readdirSync(join(root, "packages/js/ui"))) {
    const manifest = JSON.parse(
      readFileSync(join(root, "packages/js/ui", directory, "package.json"), "utf8"),
    ) as { name: string; exports: Record<string, string> };
    assert.ok(manifest.exports["./styles.css"], `${manifest.name} exports no stylesheet`);
    assert.ok(
      styles.includes(`@import "${manifest.name}/styles.css";`),
      `the demo does not import ${manifest.name}/styles.css`,
    );
  }
});
