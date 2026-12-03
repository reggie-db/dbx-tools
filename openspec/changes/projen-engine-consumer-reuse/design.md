# Design

## Context

See proposal.md for the motivation. The facts below shape the approach. They
were observed in the source on 2026-12-03, at the commit after
`chore(release): 0.11.9`.

- `projen/package.json` already depends on `@dbx-tools/core`,
  `@dbx-tools/shared-core`, `@dbx-tools/path`, `@dbx-tools/auth`, and
  `@dbx-tools/cli-args` through `workspace:*`. There is no cycle: the only edge
  into the engine is appkit's dev dependency. Bun consumes those packages from
  source `index.ts`, so synthesis has no build bootstrap problem. External
  installs already pull core's dependency tree transitively.
- `DiscoveredTypeScriptPackageOptions` already carries name, description,
  entrypoint, and publishable (`project-js.ts:597`). `vitestFiles` is consumed
  in the subproject constructor (`project-js.ts:942-948`), which is why the
  repository does a spec lookup inside `resolvePackageOptions`.
- `applyPackageSpecs` reads extra-member manifests with raw
  `readFileSync`/`JSON.parse`, which duplicates `readPackageManifest`
  (`packages.ts:275`). It exists so that `devWorkspaceDeps: ["projen"]` can be
  validated.
- The demo name branch in `.projenrc.ts` is a no-op. The default name is already
  `@dbx-tools/demo`, and the app root forces `publishable: false` after the
  callback (`project-js.ts:1717`).
- There are 2 `configure` callbacks in total, both in
  `projenrc/packages/node.ts`. One is a post-compile exec (model-gateway). The
  other is two pre-compile execs plus an `assets/tsconfig.json` (tunnel).
- The engine test lane lists `format:check` (`project-js.ts:1180`), but only
  the repository creates it (`projenrc/lint.ts:30`). Lanes are filtered by
  `tryFind`, so external consumers silently lose the gate.
- The engine's ESLint `dirs` omit `projenrc` (`project-js.ts:1579`). The root
  tsconfig already accepts `include` (`tsconfig.ts:20,81`).
- The generated `.prettierignore` already contains `**/.*` and `**/.*/**`. The
  `.claude/...` Prettier ignores in `projenrc/repository.ts:20-21` are
  redundant.
- The repository policy that lives in the engine: the
  `graphiti:python-sync:check` lane (`project-js.ts:1183`);
  `OWNED_HELPER_FILES` and the test path (`shared-core-usage.ts:41-47,179`);
  path-prefix runner groups (`workspace-validation.ts:95,186-201`); and the
  `onnxruntime-node` entry in `DEFAULT_ALLOW_BUILDS` (`pnpm-workspace.ts:110`).
- The Python sync already validates that each `find` matched at least once
  across all files (`projen/tasks/python-sync.ts:181-210`). It does not count
  per entry, and its errors name only the raw find text.
  `graphiti-verify-tag.ts` compares an unpeeled `ls-remote` SHA, so an
  annotated tag would fail.
- The public npm registry URL is declared in
  `projen/src/release-context.ts:9`,
  `packages/js/node/core/src/project-utils.ts:510`, and
  `packages/js/node/core/src/dependency-resolver.ts:19`.

## Goals / Non-Goals

**Goals:**

- Every generic behavior that `projenrc/` builds by hand becomes an engine
  option or default, exercised by `external-project.test.ts`.
- `projenrc/` holds only data and genuinely repository-unique tasks.
- The engine holds no dbx-tools-only names or paths.
- Helpers with an obvious owner in core, shared-core, or shared-fs move there,
  and their call sites update in the same change.

**Non-Goals:**

- No `ProjenrcModule`, `root.use()`, or declarative task table. Plain
  `configureX(root)` functions and native `addTask` already work. A wrapper
  would conflict with the AGENTS.md rule against wrapping native functionality.
- No import-based inference of workspace dependencies. Type-only, test-only, and
  tooling imports make it unreliable. Validation stays manifest-based.
- No generic post-synth command component. There are only two callers
  (`PythonNodeRuntime`, `BrandPackageAssets`).
- No split of `project-js.ts` into smaller modules beyond what moving code
  requires. Seams were identified (package identifier, install-only child,
  validation tasks, lint components), but splitting is a separate change.
- Semver helpers in `workspace-version.ts`, `lazyRequire`, `mixin.create`, and
  `moduleSegmentToCamel` stay engine-local.

## Decisions

### D1. Package declarations: a `packages` option applied during discovery

Add `packages?: readonly DBXToolsPackageSpec[]` to the root options. The
discovery loop (`project-js.ts` around lines 1712 and 1746) matches specs by
`memberPath`. It merges `name`, `publishable`, `description`, `vitestFiles`, and
`codegenInputs` into the constructor options. After the tag mixins install,
it applies dependencies, peers, includes, files, bins, exports, and lifecycle
steps.

```ts
interface DBXToolsPackageSpec {
  readonly path: string;
  readonly name?: string;
  readonly description?: string;
  readonly publishable?: boolean;
  readonly vitestFiles?: readonly string[];
  readonly codegenInputs?: readonly string[];
  readonly deps?: DependencyGroups;
  readonly devDeps?: DependencyGroups;
  readonly optionalPeers?: DependencyGroups;
  readonly includes?: readonly string[];
  readonly packageFiles?: readonly string[];
  readonly bins?: Readonly<Record<string, string>>;
  readonly exports?: Readonly<Record<string, string>>;
  readonly preCompile?: readonly string[];
  readonly postCompile?: readonly string[];
  readonly configure?: (project: DBXToolsTypeScriptProject) => void;
}
interface DependencyGroups {
  readonly workspace?: readonly string[];
  readonly catalog?: readonly string[];
  readonly raw?: readonly string[];
}
```

The specs could have stayed keyed by identifier. Path matching was chosen
because it is unambiguous before names are resolved, and it removes the need
for `tag`. It also lets `name` overrides live in the spec. The identifier is
derived from the resolved name and used only for dependency references.

`resolvePackageOptions` was also considered for widening to return full
options. It was rejected: it keeps a callback where data suffices, and the
README already reserves it for dynamic cases. It stays for those cases.

`bins` and `exports` remain records, because their keys are genuinely dynamic
(command names and export subpaths).

The engine builds the identifier-to-name map from discovered subprojects plus
`readPackageManifest` over `extraWorkspaceMembers`. It does not use
`recordedPackages`, because `pnpm-workspace.yaml` is not written yet at
construction.

The Vitest dev dependency is added by the engine when `vitestFiles` is set.
That moves `vitest@catalog:` from the spec into engine output. The manifest
dependency order may change, which is the expected diff.

### D2. Lint and format scope owned by the engine

- Add `formatPaths?: readonly string[]` (default `["."]`). The engine creates
  `format` (with `--write`) and `format:check` (with `--check`) from the same
  list.
- When `projenrc/` exists at the root, the engine adds `projenrc` to the ESLint
  dirs and `projenrc/**/*.ts` to the root tsconfig include.
- Add `eslintMaxOldSpaceMb?: number`, applied to `eslint` and `eslint:fix`. The
  repository sets 8192. The engine has no default until a heap need is measured
  outside this repository.

### D3. Typed root options and a root project type

- `pnpmOptions.allowBuilds` is passed in the constructor. It replaces
  `configureCatalog`'s `allowBuild`. The option exists today as
  `DBXToolsPNPMWorkspaceOptions`, and implementation must verify the field name
  first.
- `rootTsconfig.include` stays as is. D2 covers the `projenrc` case.
- Add `bumpSteps?: readonly string[]`.
- Add `ignorePatterns?: readonly string[]`, which feeds `.gitignore`. A
  default agent-tool group joins the engine's ignore groups. No Prettier
  mirror is needed, because dotfile globs already cover these trees.
- Export `DBXToolsRootProject` as the `DBXToolsNodeProject` class type with
  `pnpmWorkspace` and `rootTsconfig` narrowed to required. `DBXToolsRootTsconfig.config`
  becomes non-optional for the root.
- Drop the redundant `scope` from `.projenrc.ts` only after a test proves that
  `resolveIdentity` derives it from a scoped `name`.
- `SlopConfig` owns the `slop:review` script.

### D4. Release docs defaults

Add `siteRoot` to `ReleaseDocsOptions`. When it is set, the engine prepends the
Node setup step (`NODE_VERSION`) and the Pages configuration step, and it
defaults `artifactPath` to `${siteRoot}/dist`. Repository steps stay in
`projenrc/release.ts`, typed with `satisfies release.ReleaseDocsOptions`.

Implementation must first check that `renderWorkflowSetup` does not already
install Node in the docs job. If it does, the default omits that step.

`releasePythonRoot` is removed. The release task reads the root lazily from
`dbxToolsConfig`, which `DBXToolsPythonWorkspace` writes. This follows the
existing `pythonNodeRuntimeDirectory` pattern, because the release task is
constructed before the Python workspace.

### D5. Python upstream sync

- `replace` becomes
  `readonly { find; replace; description?; count? }[]`. Counts are tallied
  per entry across all synced files. Duplicate `find` values are rejected at
  synthesis.
- `upstream: { repo, commit, tag?, subdirectory? }` generates
  `<name> @ git+<repo>@<commit>#subdirectory=<sub>`. When a tag is set, it also
  generates a `<package>:python-sync:verify-tag` task, run by the engine-shipped
  script through `taskCommand()`. That script runs
  `git ls-remote <repo> refs/tags/<tag> refs/tags/<tag>^{}` and prefers the
  peeled line.
- A single `commit` field replaces `tagCommit`/`syncCommit`. They are equal
  today, and keeping two values invites drift.
- The tag-equals-version assertion stays in `projenrc/constants.ts` as
  repository policy.
- `nodeBindings` accepts a `string | NodeBindingOptions`. When `modules` is
  empty, it uses `["bindings"]` if that namespace exists, and otherwise
  auto-discovers.
- `shared-model` and `shared-graphiti` currently auto-discover, likely binding
  `display`, `openaiChat`, and `options`. The default does not change them,
  because neither exports `bindings`. The implementation diffs their generated
  bindings to confirm.
- `requiresPython` defaults to `>=<ruffTarget>`. The repository keeps its
  explicit `>=3.11,<4`.

### D6. Repository policy out of the engine

- Validation lanes discover every task whose name ends in `:python-sync:check`.
- Runner groups derive from the `shared`, `ui`, and `app` tags. `docs/scripts/`
  stays a root-owned group passed in as an option.
- `SharedCoreUsage` takes `ownedHelperFiles` and `testDirectory` options, and
  the root supplies them.
- `onnxruntime-node` leaves `DEFAULT_ALLOW_BUILDS`. The repository declares it
  next to `isolated-vm`. The AppKit catalog pins stay, because the engine
  documents them as AppKit conventions.

### D7. Core utility centralization

| Helper | From | To | Call sites |
| --- | --- | --- | --- |
| Public npm registry URL | `release-context.ts:9`, core `project-utils.ts:510`, `dependency-resolver.ts:19` | `@dbx-tools/core` exported constant | 6 |
| Digest (`sha256`/`sha512` of strings, buffers, files) | `codegen.ts`, `python-node-bindings.ts`, `workspace-vendor.ts`, `npm-release.ts`, `tasks/python-sync.ts`, `tasks/verify-publications.ts` | `@dbx-tools/core` (node-only, so not shared-core) | 9 |
| Write file if content changed | `codegen.ts:378`, `_python-node-bindings-generator.ts:1123` | `@dbx-tools/core` file module | 2 (barrels keep their specialized writer) |
| Uncached git runner | ad hoc `git` spawns in `tasks/release*.ts`, `tasks/python-sync.ts`, `workspace-validation.ts`, `workspace-manifest.ts` | `@dbx-tools/core`, exported beside the existing private cached `gitCommand` | ~18 |
| npm package-name parsing | `PackageIdentifier` in `project-js.ts:102` | `@dbx-tools/shared-core` | 19 |
| `indent` | `templates.ts` `indentBlock` | `@dbx-tools/shared-core` `string-utils`, beside `dedent` | 14 |
| POSIX path conversion | `packages.ts:64` `toPosix` | `@dbx-tools/shared-fs` `toPosix` | ~48 |

Notes on the table:

- The registry constant's spelling (with or without a trailing slash) is fixed
  in one place. Callers that build URLs use the `URL` constructor or join
  explicitly.
- The git runner is uncached by default. The existing cached remote-URL lookup
  keeps its cache.
- The shared-fs `toPosix` replaces every backslash, while the engine's version
  splits on the host `sep`. On POSIX hosts the shared-fs behavior differs only
  for paths containing a literal backslash. Workspace paths never contain one,
  and a test pins that assumption.
- `projenrc/branding.ts` switches to core `spawnSync` with `bunExecutable`.
- Every helper moves without a re-export from the old location. New core
  exports regenerate the barrels and API docs, and each export carries JSDoc.

Rejected options: moving `toPosix` into shared-core would create a second owner
next to shared-fs. Keeping the engine-local digest copies would leave 9
near-identical blocks.

## Risks / Trade-offs

- [Engine-wide defaults change external output: `format:check`, `projenrc`
  linting, and agent ignores] → The change is marked BREAKING in the release
  notes and covered by `external-project.test.ts` assertions. `formatPaths`
  lets consumers narrow scope.
- [Path-matched specs drift when a package moves] → The unknown-path error
  fails synthesis immediately.
- [Applying specs after tag mixins changes dependency insertion order] → The
  generated manifests are diffed. Only ordering differences are accepted.
  Projen sorts dependencies, so the expected diff is limited to the
  Vitest placement.
- [Removing `onnxruntime-node` from the defaults breaks a consumer that uses
  `@mastra/fastembed`] → The release notes say so. The repository's own
  allowance keeps this monorepo unchanged.
- [Core API growth increases the public surface] → Only helpers with two or
  more call sites move. Each one gets tests in its owning package.
- [The `toPosix` behavior difference] → A unit test pins the engine's inputs
  before the swap.
- [Lockstep breakage across engine, core, and repository] → One change updates
  all callers. Run `bun run build`, `bun run version:check`, and
  `bun run bun-lockfile -- --check`.

## Migration Plan

Land the work in the order given in tasks.md:

1. Core helpers first.
2. Then the engine options, each with external-project test coverage.
3. Then the repository migration, which deletes `package-spec.ts` and `lint.ts`
   in the same group that introduces their engine replacement.
4. Then the reverse moves of repository policy out of the engine.

After each group, run one `bunx projen` and diff the generated output against
the previous group. Accept only the intended diffs listed in the proposal.

Rollback is a revert of the group's commit. No persisted state or published API
outside this monorepo depends on intermediate states, because the release
happens once, after all groups.

## Open Questions

- Does `renderWorkflowSetup` already install Node in the docs job? This only
  decides whether D4 prepends the step. It does not change the option shape.
- Is the 8 GB ESLint heap still needed after the single-invocation ESLint
  change? This only affects the value this repository passes.
