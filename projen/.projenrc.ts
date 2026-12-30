/**
 * Self-synthesizing projen config for the `@dbx-tools/projen` engine.
 *
 * This project is intentionally a VANILLA projen `TypeScriptProject` - it does
 * NOT build on the dbx-tools engine it ships (no self-hosting), so it can be
 * synthesized and edited without the bootstrap cycle dogfooding would create.
 * It lives inside the repo AND is a member of the single bun workspace (the
 * root lists `projen` via `extraWorkspaceMembers`, since this project synthesizes
 * ITSELF and is not a root subproject).
 *
 * The `@dbx-tools/*` packages the engine imports are workspace siblings, declared
 * `workspace:*` so bun links them from local source.
 */
import { fileURLToPath } from "node:url";
import { DependencyType, javascript, typescript } from "projen";
import { NodePackageManager } from "projen/lib/javascript";
import { BUN_LOCKFILE_BIN } from "./src/bun-lockfile.ts";
import { BUN_VERSION } from "./src/bun-workflow.ts";
import { PROJEN_VERSION } from "./src/projen-version.ts";
import { BUN_CORRECTNESS_ARGS } from "./src/workspace-validation.ts";
import { readWorkspaceVersion } from "./src/workspace-version.ts";

const PACKAGE_VERSION = readWorkspaceVersion(fileURLToPath(new URL("..", import.meta.url)));

const project = new typescript.TypeScriptProject({
  name: "@dbx-tools/projen",
  defaultReleaseBranch: "main",
  npmAccess: javascript.NpmAccess.PUBLIC,
  // A member of the single bun workspace. No nested `pnpm-workspace.yaml` marker is
  // needed - bun resolves the `workspace:*` sibling deps from the root install.
  packageManager: NodePackageManager.BUN,
  projenVersion: PROJEN_VERSION,
  // The projenrc runner is reset to `bun` below (bun runs `.ts` directly). This
  // package is `type: module` and `.projenrc.ts` does a directory import
  // (`projen/lib/javascript`); bun resolves it fine.
  projenrcTs: false,
  typescriptVersion: "^5.9.3",
  // Consumed as TypeScript source via bun (its `main`/`exports` point at .ts),
  // so there is no build/emit step to wire and no jest or lint ceremony; the
  // repository root lints this package.
  sampleCode: false,
  jest: false,
  eslint: false,
  // No GitHub component (a workflow under `projen/.github/` would never run -
  // GitHub Actions only executes workflows from the REPO-ROOT `.github/`).
  // The root release workflow publishes this workspace member.
  github: false,
  buildWorkflow: false,
  release: false,
  entrypoint: "index.ts",
  entrypointTypes: "index.ts",
  repository: "git+https://github.com/reggie-db/dbx-tools.git",
  repositoryDirectory: "projen",
  tsconfig: {
    compilerOptions: {
      rootDir: ".",
      module: "ESNext",
      moduleResolution: javascript.TypeScriptModuleResolution.BUNDLER,
      target: "ES2022",
      lib: ["ES2022"],
      types: ["node", "bun"],
      skipLibCheck: true,
      // The same override and index-access checks the generated packages use.
      noImplicitOverride: true,
      noUncheckedIndexedAccess: true,
      // This package ships SOURCE (run directly by Bun), so it never emits - but its
      // own modules carry the same explicit `.ts` specifiers the packages use,
      // which the compiler only accepts with this on.
      noEmit: true,
      allowImportingTsExtensions: true,
      incremental: true,
      tsBuildInfoFile: "../.tmp/tsbuildinfo/projen.tsbuildinfo",
      // The Oxlint JS plugin ships as plain ESM (Node will not strip types beneath
      // `node_modules`); JSDoc keeps it typechecked.
      allowJs: true,
      checkJs: true,
    },
    include: ["index.ts", "src/**/*.ts", "tasks/**/*.ts", "oxlint/**/*.js"],
  },
  // The repository root compile type-checks the tests next to the package, so
  // they keep separate incremental state.
  tsconfigDev: {
    compilerOptions: { tsBuildInfoFile: "../../.tmp/tsbuildinfo/projen-test.tsbuildinfo" },
  },
  deps: [
    "@clack/prompts@^1.7.0",
    // `workspace:*` now that `projen/` is a MEMBER of the single bun workspace:
    // bun links these packages from local source and rewrites them to the exact
    // published version at publish time (root synthesis supplies that version),
    // so the engine still cannot resolve an older sibling than it was built with.
    "@dbx-tools/auth@workspace:*",
    "@dbx-tools/cli-args@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/path@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "commander@catalog:",
    "constructs@^10.6.0",
    "is-identifier@^1",
    "node-stdlib-browser@^1.3.1",
    "oxc-parser@^0.90.0",
    "smol-toml@catalog:",
    "ts-to-zod@^5.1.0",
    "typescript@catalog:",
    "zod@catalog:",
  ],
  peerDeps: [`projen@${PROJEN_VERSION}`],
  devDeps: [`@types/bun@${BUN_VERSION}`, "@types/node@^24.6.0", "yaml@catalog:"],
});
project.deps.removeDependency("constructs", DependencyType.BUILD);
project.deps.removeDependency("typescript", DependencyType.BUILD);

// Preserve the version read from the shared workspace VERSION. The TypeScriptProject
// constructor's `version` option is ignored when `release: false`, so use the
// native package version API.
project.package.addVersion(PACKAGE_VERSION);

// This package is consumed as TS source; publish the source subpaths, not a
// compiled `lib/`.
project.package.addField("type", "module");
project.package.addBin({
  [BUN_LOCKFILE_BIN]: "./tasks/bun-lockfile.ts",
});
project.package.addField("exports", {
  ".": "./index.ts",
  "./pypi-trusted-publisher-instructions":
    "./tasks/pypi-trusted-publisher-instructions.ts",
  "./python-release-packaging": "./src/python-packaging.ts",
  "./release-packaging": "./src/npm-packaging.ts",
  // Loaded by Oxlint from the generated root `.oxlintrc.json`.
  "./oxlint-plugin": "./oxlint/plugin.js",
  // Loaded by generated AppKit `client/vite.config.ts`; the root barrel would pull
  // the whole generator into the Vite config.
  "./package.json": "./package.json",
});

// This package ships SOURCE (its `main`/`exports`/task scripts all point at
// `.ts`, run directly by Bun), so the published tarball must contain the TypeScript, not
// the compiled `lib/`. A `files` allowlist is the idiomatic, self-contained way
// to say exactly that - it takes precedence over projen's generated `.npmignore`
// (which excludes `/src/`), so `index.ts` (re-exports `./src/*`), the `src/`
// modules, and the `tasks/` scripts a consumer runs as
// `bun <engine>/tasks/*.ts` are all present. Runtime shims belong to the
// standalone Python package, not the generator.
project.package.addField("files", ["index.ts", "src", "tasks", "oxlint"]);

// The repository root lints with Oxlint, which keeps no cache.
project.gitignore.removePatterns("# Optional eslint cache", ".eslintcache");

// Keep `.projenrc.ts`/`projenrc/` out of the published tarball.
project.npmignore?.exclude(".projenrc.ts", "projenrc/");

const projenrc = new typescript.ProjenrcTs(project, {
  runner: typescript.TypeScriptRunner.nodejs(),
});
if (project.tsconfig) projenrc.tsconfig.addExtends(project.tsconfig);
projenrc.tsconfig.removeInclude("**/*.ts");
project.defaultTask?.reset("bun .projenrc.ts");
project.tasks.tryFind("install:ci")?.reset("bun install");
project.testTask.env("NODE_ENV", "test");
project.testTask.exec(`bun test ${BUN_CORRECTNESS_ARGS.join(" ")} test`);
project.synth();
