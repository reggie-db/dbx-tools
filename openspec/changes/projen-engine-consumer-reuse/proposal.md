# Proposal

## Why

`faster-builds-and-modular-projenrc` split the root definition into `projenrc/`
modules. That split made it easier to see that about a third of
`projenrc/` (1,488 lines) re-implements, post-processes, or works around
behavior that `@dbx-tools/projen` already owns or should own. Examples:

- the package-spec applier re-reads manifests the engine already reads;
- `resolvePackageOptions` branches on hard-coded member paths;
- the `format` task is reset and rebuilt by hand;
- the root tsconfig, pnpm build allowances, and Prettier ignores are mutated
  after construction;
- typed engine options are bypassed with `as const` and `satisfies Record`.

External consumers of `@dbx-tools/projen` cannot reuse any of this. They get no
`format:check` gate at all, because the engine lists it as a test lane but never
creates it.

The leak also runs the other way. The engine still contains dbx-tools-only
policy: a `graphiti:python-sync:check` lane, a shared-core usage file list, path
prefixes for runner groups, and an `onnxruntime-node` build allowance. Generic
helpers are also spread across the engine instead of living in their owning
packages: content digests, write-if-changed, the public npm registry URL
(declared three times), npm package-name parsing, and POSIX path conversion.
`@dbx-tools/core` and `@dbx-tools/shared-core` already own this kind of helper,
and the engine already depends on both.

## What Changes

- **Engine-owned package declarations.** Add a typed `packages` option to the
  root project. It replaces `projenrc/package-spec.ts`. Specs are matched by
  member path, and they carry `name`, `publishable`, `description`,
  `vitestFiles`, `codegenInputs`, grouped dependencies (workspace, catalog,
  raw), optional peers, includes, package files, bins, exports, and
  pre-compile and post-compile steps.
  - The engine validates every workspace identifier against discovered members
    and extra members (such as the engine itself). It reads manifests with its
    existing manifest reader.
  - The path branches in `resolvePackageOptions` and the no-op demo branch are
    deleted.
  - Tags are derived from the package root instead of being repeated 44 times.
  - Packages that declare `vitestFiles` get the Vitest dev dependency from the
    engine.
  - `configure` remains as an escape hatch for the one remaining unique case:
    the tunnel `assets/tsconfig.json`.
- **Engine-owned lint and format.**
  - The engine creates the `format` and `format:check` pair from a typed
    `formatPaths` option.
  - When `projenrc/` exists, the engine lints and type-checks it automatically.
  - The engine applies the ESLint heap setting to both `eslint` and
    `eslint:fix`.
  - `projenrc/lint.ts` is removed.
- **Typed constructor options instead of post-construction mutation.**
  - The root tsconfig include, pnpm `allowBuilds`, and agent-tool ignore
    patterns (`.claude/worktrees/`, `.claude/settings.local.json`, `.codex/`,
    `.kanna/`) become constructor options or engine defaults.
  - Engine-owned task extensions (`bump` steps) get typed options instead of
    `tasks.tryFind(...)?.exec(...)`.
  - A root-only project type exposes `pnpmWorkspace` and `rootTsconfig` as
    required fields, so consumers no longer need optional chains or `!`
    assertions.
  - `SlopConfig` registers the `slop:review` script itself.
- **Release docs defaults.** `releaseDocs` gains a `siteRoot` option. The
  engine supplies the Node setup step, the Pages configuration step, and the
  artifact path. The consumer declares only repository-specific build steps,
  typed as `release.ReleaseDocsOptions`. `releasePythonRoot` is derived from
  the Python workspace instead of being passed separately.
- **Python upstream sync.**
  - `sync[].replace` becomes a typed patch list. Each patch has an optional
    description and an optional exact match count. Duplicate `find` values are
    rejected.
  - `sync[].upstream` (`repo`, `tag`, `commit`, `subdirectory`) generates the
    pip source string and a tag-verification task. That task peels annotated
    tags.
  - `nodeBindings` defaults `modules` to `["bindings"]` when the entrypoint
    exports a `bindings` namespace, and it accepts a bare package-name string.
  - Redundant `workflowPythonVersion` and `lintPaths` values are removed.
    `requiresPython` defaults from `ruffTarget`.
  - This retires the hand-built `graphiti:sync:verify-tag` task and its script.
- **Repository policy moves out of the engine.**
  - The engine discovers `*:python-sync:check` lanes instead of hard-coding
    `graphiti`.
  - Runner groups are derived from package tags instead of path prefixes.
  - The shared-core usage policy (owned helper files and the test directory)
    becomes options supplied by the root.
  - The `onnxruntime-node` build allowance moves into this repository's
    configuration.
- **Core utility centralization.**
  - `@dbx-tools/core` exports the public npm registry URL (deduplicating its
    own two copies and the engine's), a content digest helper, a
    write-if-changed helper, and an uncached git runner.
  - `@dbx-tools/shared-core` exports npm package-name parsing (replacing the
    engine's `PackageIdentifier`) and an `indent` helper next to `dedent`.
  - The engine replaces its local `toPosix` with `@dbx-tools/shared-fs`
    `toPosix`, which adds that dependency.
  - `projenrc/branding.ts` uses the core subprocess helpers instead of raw
    `execFileSync`.
  - All call sites move in the same change, with no re-exports.
- **BREAKING (engine API):** `PythonSourceSyncOptions.replace` changes from a
  map to a list. `PackageIdentifier` leaves `projectJs`. Consumers that relied
  on the default `onnxruntime-node` allowance must declare it.
- **BREAKING (external consumers' generated output):** consumers gain
  `format:check` in their test lane, and they get linting and type-checking of
  `projenrc/` when that folder exists.

## Capabilities

### New Capabilities

- `projen-consumer-options`: The typed contract external and in-repo consumers
  use to configure a `@dbx-tools/projen` workspace. It covers package
  declarations, format and lint scope, ignore defaults, release docs defaults,
  root project typing, and the rule that engine defaults carry no
  repository-specific policy.
- `python-upstream-sync`: Pinned upstream Python source synchronization. It
  covers typed patches with match validation, tag-to-commit verification, and
  Node binding module defaults.

### Modified Capabilities

- `projen-configuration`: The package-declaration requirement moves from
  repository-local typed records to engine-owned declarations matched by path.
  The generic-behavior requirement grows to cover lint and format, release
  docs, and Python sync, and to require that shared helpers come from
  `@dbx-tools/core`, `@dbx-tools/shared-core`, or `@dbx-tools/shared-fs`.

## Impact

- Engine: `projen/src/project-js.ts`, `packages.ts`, `project.ts`,
  `tsconfig.ts`, `pnpm-workspace.ts`, `release.ts`, `slop-config.ts`,
  `project-py.ts`, `python-node-bindings.ts`, `workspace-validation.ts`,
  `shared-core-usage.ts`, `codegen.ts`, `_python-node-bindings-generator.ts`,
  `release-context.ts`, `npm-release.ts`, `bun-lockfile.ts`, `templates.ts`,
  `projen/tasks/python-sync.ts`, `projen/tasks/verify-publications.ts`,
  `projen/tasks/release*.ts`, `projen/README.md`, and `projen/test/**`
  (including `external-project.test.ts`).
- Repository: `.projenrc.ts`. `projenrc/package-spec.ts`, `lint.ts`, and
  `projen/tasks/graphiti-verify-tag.ts` are removed. `projenrc/packages/*.ts`,
  `catalog.ts`, `release.ts`, `repository.ts`, `tasks.ts`, `branding.ts`, and
  `python.ts` shrink.
- Core packages: `packages/js/node/core/src` (registry constant, digest,
  write-if-changed, git runner) and `packages/js/shared/core/src` (package-name
  parsing, `indent`), plus their generated barrels and API docs. The engine
  gains a `@dbx-tools/shared-fs` dependency.
- Generated files: this repository's generated output stays byte-identical,
  except for diffs listed in the design (Vitest dev dependency placement and
  possible binding namespace changes for `shared-model` and `shared-graphiti`).
  External consumers see the breaking output changes above.
- Expected size: `projenrc/` shrinks by roughly 170-200 lines. The engine
  grows by roughly 150-200 lines that every consumer reuses.
