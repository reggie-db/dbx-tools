---
id: doc-126
title: 2026-12-03-faster-builds-and-modular-projenrc - design
type: other
created_date: '2026-12-11T22:44:34Z'
updated_date: '2026-12-11T22:58:34Z'
---
> Imported supporting material for [TASK-7](../../../../tasks/task-7%20-%202026-12-03-faster-builds-and-modular-projenrc.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See proposal.md (Why) for the motivation and the measured baseline. Current
facts that shape the approach:

- **Bun.** Workspace-pinned at 1.4.5; the 1.4.4 CLI was observed locally. Two
  relevant flags exist:
  - `bun run --parallel --no-exit-on-error <scripts...>` (Foreman-style output).
  - `bun test --parallel=N`, `--timings`, `--update-timings`, `--shard`, and
    `--changed`.
- **Projen 0.105.14.**
  - Task steps run serially, and there is no native parallel-step primitive.
  - `javascript.Eslint` accepts `dirs`, `commandOptions.extraArgs`, and
    `prettier`.
  - It hard-codes `ESLINT_USE_FLAT_CONFIG=false`.
  - `ProjenrcTs` defaults `projenCodeDir` to `projenrc`, and
    `tsconfig.projen.json` already includes `projenrc/**/*.ts`.
  - The generator attaches `ProjenrcTs` only to the root project
    (`projen/src/project-js.ts:1361`) and resets the default task to
    `bun .projenrc.ts` (`:1393`).
- **TypeScript 5.9.3.**
  - Root `compile` is one `tsc --build` over about 50 projects, followed by five
    packages that each run their own pre-compile, compile, and post-compile
    chain: demo, appkit-model-gateway, tunnel, ui/appkit, and projen
    (`project-js.ts:1052-1066`).
  - Packages publish source types (`"types": "index.ts"`), so each program
    re-checks the sibling source it imports.
- **ESLint.** `.projenrc.ts:250-260` resets the native ESLint task into three
  serial invocations, with no recorded rationale. Type-aware linting runs
  through `projectService`, and `plugin:prettier/recommended` is enabled.
- **Generators.** They run in `GeneratedSource.postSynthesize`
  (`project-js.ts:977-983`). Barrels and bindings already avoid redundant work.
  Codegen (`codegen.ts:336-339`) and branding (`.projenrc.ts:40-48`) write
  unconditionally. The Python runtime bundle is built in postSynth, again in
  pre-compile, and again by its check (`python-node-runtime.ts:46-54`).
- **Stale-binding cleanup.** `existingBindingDirectories`
  (`python-node-bindings.ts:347-372`) walks the whole repository with only a
  fixed list of folder names to skip, then calls `rmSync` on every stale match.
- **Release** (`projen/tasks/release.ts`):
  - Runs `eslint:fix` (`:592`), then serial validation (`:618-620`), then
    Genie release notes before the tag (`:621-646`).
  - Defaults to watching GitHub Actions with a 2-second poll (`:33`, `:290-311`,
    `:717-732`).
  - `bump.ts:46-47` synthesizes twice.
  - In the workflow, the verifier `needs` docs (`projen/src/release.ts:216`), and
    `build-release` is one job.
- **Pre-existing failures.** Ten ESLint errors in `packages/js/node`, plus 12-15
  unit test failures whose set changes between runs. This plan does not fix
  them, but every lane change must leave the failure set unchanged.

## Goals / Non-Goals

**Goals:**

- Cut full `build` wall time from about 5-6 minutes to close to the slowest
  lane (target: under 2 minutes cold, under 1 minute warm on the same machine).
- Make `release` return in the time local validation takes, plus push time.
- Stay native: configure the Projen and Bun features that already exist, rather
  than adding runners or wrappers.
- Keep barrels, codegen, bindings, and sync automatic during synthesis.
- Split `.projenrc.ts` into modules with zero generated-output diff.

**Non-Goals:**

- Composite TypeScript project references with declaration emit. This changes
  package type surfaces. Revisit only if warm `compile` stays above 15 seconds
  after incremental state lands.
- Migrating ESLint to flat config, or ESLint to Biome. Projen 0.105 hard-codes
  eslintrc mode, and Biome lacks the type-aware `no-floating-promises` and
  `return-await` rules. Tracked as an ESLint v10 risk.
- Fixing the pre-existing lint errors or flaky unit tests.
- Replacing the custom release graph with Projen's `Release` component. The
  bypass is justified by staged 409 recovery and content-digest checks.
- Changing `pnpm-workspace.ts` or `bun-lockfile.ts`. Both cover gaps that Projen
  and Bun leave open: Projen gates pnpm configuration on the package manager,
  and Bun has no registry rewrite.

## Decisions

### D1. Concurrent lanes via `bun run --parallel`, not a custom runner

The `test` task becomes a single exec step:

```
bun run --parallel --no-exit-on-error \
  eslint format:check py test:unit test:integration
```

`py` is a new lane task: `py:sync`, then ruff check, ruff format check, then
pytest, all running with `--no-sync`.

The `build` task keeps the sequence `default → pre-compile`, then runs `compile`
together with the `test` lanes in one parallel group, then `post-compile` and
`package`.

The root `package.json` scripts already map each name to `projen <task>`, so
Bun's runner reuses the task definitions unchanged. Each lane costs about 0.3
seconds of CLI start-up.

- **Alternative: a TypeScript parallel task runner in `projen/tasks`.** Rejected.
  Bun already owns this capability (AGENTS.md: configure owners directly).
- **Alternative: run lanes as separate CI jobs only.** Rejected. Local runs are
  the main pain point.
- **Lane dependencies.** A lane may join the parallel group only after a check
  confirms it does not read compile outputs (`lib/`, `dist/`, `*.tsbuildinfo`).
  The publish and packed-consumer tests read task definitions and source, but
  each lane is verified during implementation.

The implementation check removed every workspace `lib/`, `dist/`, and
`*.tsbuildinfo` output before running each lane alone. Every lane reached its
normal result without recreating compile output. Writes are disjoint:

- ESLint writes only `.tmp/eslint/`.
- `format:check`, runtime freshness, binding freshness,
  `graphiti:python-sync:check`, and `docs:check-source` are read-only.
- `py` writes uv/pytest caches, while `test:unit` writes the Bun timing file and
  package-local Vitest caches.
- Integration fixtures temporarily rewrite package manifests only inside their
  isolated fixture transactions and restore them before completion.
- `docs:check-readmes` owns `.docs-build/`; no other concurrent lane reads it.

The generated `test` command uses `bun run --parallel --no-exit-on-error`, and
`build` adds `compile` to the same group. Setting
`DBX_TOOLS_SEQUENTIAL_VALIDATION=1` selects Bun's sequential runner without
changing the lane list or failure aggregation.

### D2. One native ESLint invocation with a content cache

1. Delete the `eslintTask.reset()` block.
2. Set `dirs` on the native component to the current eight roots.
3. Pass `commandOptions.extraArgs` with
   `["--cache", "--cache-strategy", "content", "--cache-location", ".tmp/eslint/"]`.
4. Set `prettier: false` on the ESLint component.
5. Add a `format:check` task that runs `prettier --check` over explicit source
   roots instead of `.`, so the walk stops descending into `.scratch`, `.claude`,
   `.venv`, and `.docs-build`.
6. Narrow `format` to the same roots.

Release validation removes `.tmp/eslint/` before running ESLint.

The cache does not track changes in dependency types. That is acceptable
locally, because release validation runs uncached.

- **Alternative: keep three invocations but run them in parallel.** This is the
  fallback if one process exceeds an acceptable resident-memory limit, measured
  with `/usr/bin/time -l`. It would still use native `dirs` per lane rather than
  `reset()`.

### D3. Parallel `bun test` with local timings

`test:unit` gains these flags:

```
--parallel --timings .tmp/bun-test-timings.json --update-timings
```

The timings file stays local and gitignored. CI runs without it.

`--parallel` implies `--isolate`, which may change behavior for tests that leak
state. The acceptance gate is three runs whose failure set is a subset of the
serial baseline's union.

The `test:changed` evaluation keeps `test-workspace.ts` as the entry point,
because it also routes Vitest packages and Python. The Bun-test file selection
inside it is compared against `bun test --changed` on three sample diffs. If
the two agree, the custom selection logic is replaced with Bun's native flag.

The three comparisons did not agree, so the custom selector remains:

| Changed path | Dependency-aware selection | Bun `--changed` selection |
| --- | --- | --- |
| `packages/js/shared/fs/src/base-fs.ts` | 177 tests in `shared-fs` and its reverse dependencies | `cache.test.ts`, `error.test.ts`, `memory-fs.test.ts`, `root.test.ts` |
| `packages/js/shared/fs/test/root.test.ts` | The same 177 dependency-aware tests | `root.test.ts` only |
| `AGENTS.md` | All 356 workspace tests | No tests |

Bun follows source import reachability. The workspace selector intentionally
adds reverse package dependencies and falls back to the complete suite for
root-owned configuration, so native selection would narrow coverage.

### D4. Python lint stops re-syncing

`py:lint` steps become `uv run --no-sync ruff ...`, preceded by
`spawn py:sync`, which `py:test` already uses. Inside the `py` lane, `py:sync`
runs once.

### D5. Incremental type-check, then one `tsc --build`

1. Add `incremental: true` to generated package tsconfigs, with
   `tsBuildInfoFile` under `.tmp/tsbuildinfo/<package>.tsbuildinfo`. TypeScript
   5.9 `tsc -b` supports incremental `noEmit` projects.
2. Restructure the root `compile`:
   - Run every lifecycle package's pre-compile steps first. These are the tunnel
     assets build and login bundle, the ui/appkit branding, and the gateway
     manifest.
   - Run one `tsc --build` that includes the demo, tunnel, ui/appkit, gateway,
     and projen tsconfigs.
   - Run the post-compile steps last.
3. Demo's two `tsc --noEmit` passes become entries in that build. `bun build.ts`
   stays in post-compile.

- **Alternative: composite plus references.** Deferred (see Non-Goals).

### D6. Generators stay on synthesis, but are fingerprinted and write-on-diff

- **Codegen.** Hashes its input `.d.ts` together with the generator version, and
  skips ts-to-zod when the hash matches. Writes only on a content diff. The
  static `typescript` import in `vscode.ts:10` is replaced with
  `Bun.JSONC.parse`, so the lazy load actually stays lazy.
- **Python runtime bundle.** Gets an input fingerprint following the pattern the
  bindings already use. It stays in postSynth, so it remains automatic, and the
  pre-compile build step is removed. The `:check` task compares the fingerprint
  and the content rather than rebuilding unconditionally.
- **Branding assets.** Become Projen-owned files with content generated in
  process, or a compare-before-write script. The duplicate ui/appkit pre-compile
  invocation (`.projenrc.ts:1282`) is removed.
- **Barrels.** `moduleStatements` and `moduleExports` are memoized per path, and
  the public-module predicate is unified across `barrels.ts`, `packages.ts`, and
  `project-js.ts`. This is low priority, since synthesis takes about 3 seconds.
  It is done mainly to remove the three duplicated predicates.

### D7. Stale-binding cleanup scoped to recorded packages

Candidate stale directories come only from recorded Python package module
directories, as `<module>/_generated/node`. The repository walk goes away.

- **Alternative: keep the walk but honor `.gitignore`.** Rejected. Generated
  binding directories may themselves be ignored, and any walk still crosses
  nested worktrees.

### D8. Agent worktrees ignored narrowly

Add `.claude/worktrees/` and `.claude/settings.local.json` through
`project.gitignore`. Prettier and AI-SLOP Detector inherit them from the
generated mirrors. `.claude/` as a whole stays trackable, so committed project
skills and settings remain possible.

### D9. Fix the remaining places that fight Projen

- **Direct scripts.** `dbx`, `dbx-tools`, and `slop:review` keep `setScript`,
  which avoids CLI start-up. Their duplicate `addTask` is deleted.
- **VS Code.** Drop the `EditableVsCodeSettings` merge, so `.projenrc.ts` and
  `projenrc/` own every setting. Change the folder-open task to start the
  watcher without an initial synthesis, or remove that task.

### D10. Release flow

1. **Watch.** Flip the default of `watchGithubActions` to false and print the
   run URL. Opt-in watching uses `gh run watch --exit-status`, replacing the
   custom 2-second poll loop.
2. **Validation.** Remove the `eslint:fix` step and run validation through the
   parallel `test` task. Docs checks join as their own lane, because
   `docs:check-readmes` writes into `.docs-build` and generated READMEs. Lanes
   that read those paths, if any, are confirmed during implementation.
3. **Release notes.** Start generation as a child process when validation
   starts, and await it before committing.
4. **Bump.** Use one synthesis pass. If a second pass is needed, find the
   module-load-order dependency on `VERSION`, fix it, and lock the result with
   an idempotence test.
5. **Workflow.**
   - The verifier `needs` only the publish jobs.
   - `build-release` splits into `build-npm`, `build-python`, and `build-docs`,
     with artifacts uploaded between jobs.
   - `deploy-docs` keeps waiting for publication, because docs reference
     published versions.
   - Add a Bun install cache.
   - Correct the job-order description in `projen/README.md`.

### D11. `projenrc/` layout

```
.projenrc.ts                    entry: root construction, ordered configure calls, root.synth()
projenrc/
  constants.ts                  SCOPE, roots, Graphiti pin, shared literals (one definition each)
  catalog.ts                    catalog versions, pnpm overrides, allowBuild
  package-spec.ts               PackageSpec type and applyPackageSpecs()
  packages/shared.ts            shared-* PackageSpec[]
  packages/node.ts              node-* specs plus appkit, gateway, tunnel closures
  packages/cli-ui.ts            cli, ui, ui-*, demo
  python.ts                     pythonPackages, workspace, Python tasks
  python-graphiti-patches.ts    typed { find, replace } list
  tasks.ts                      docs:*, graphiti:*, dev commands, direct scripts
  release.ts                    release docs build steps, validation tasks
  branding.ts                   branding files and gitignore
```

- Each module exports `configureX(root)` or typed data, with a leading module
  JSDoc. Only `.projenrc.ts` calls `synth()`.
- Root `tsconfig.json` include gains `projenrc/**/*.ts`, set through the root
  tsconfig API, so typed linting covers the modules without
  `allowDefaultProject`.
- `PackageSpec` replaces the `resolvePackageOptions` name map with an optional
  `name` field. The default `@dbx-tools/<identifier>` is derived in the
  generator.
- The generator gains:
  - an AI-SLOP Detector config component (ignore mirror),
  - a `vitestFiles` option that derives both the `vitest run` list and the
    `bun test --path-ignore-patterns` list,
  - a `dedent` or indentation helper replacing `pythonBlock`.
- Stale comments are removed (`297-305`, `1688-1690`, `1162-1164`, `1290`).
  Comment headers are renamed to match identifiers.
- **Per-package rc files: rejected.** Projen constructs subprojects in-process
  from the root rc, and the generator attaches `ProjenrcTs` only to the root.
  Separate rc files per package would need custom loading, which goes against
  the native-first rule.

### D12. Byte-identical gate for the split

Generated files are committed, so after the split `bunx projen` followed by
`git diff --exit-code` over the generated paths must be empty. The split lands
as a pure refactor, before any behavioral change that touches `.projenrc.ts`.

## Risks / Trade-offs

- **Memory and CPU contention.** Parallel lanes (tsc, ESLint, and Bun test
  workers) may exhaust RAM or thrash on smaller machines. Mitigation: cap
  `bun test --parallel` workers, measure peak RSS, and document an override
  (for example, an environment variable that drops to sequential mode through
  `bun run --sequential`).
- **Interleaved output.** Foreman-style prefixes make failures harder to read.
  Mitigation: every lane prints a final summary, and `--no-exit-on-error`
  aggregates exit codes.
- **Test isolation under `--parallel`.** It may surface or hide state leaks.
  Mitigation: the D3 acceptance gate, and the sequential fallback flag.
- **ESLint cache misses type-graph changes.** Mitigation: release runs uncached,
  and CI never reuses a cache.
- **Non-blocking release hides remote failures.** Mitigation: print the run URL,
  keep `--watch` available, and keep `verify-publications` as the remote gate.
- **Concurrent writers.** Docs checks write files while tests run. Mitigation:
  verify the lanes write disjoint paths, and serialize docs checks if any lane
  reads `.docs-build`.
- **Concurrent edits by other agents.** Other agents edit the same tree.
  Mitigation: land the work in small groups, each with its own synthesis and
  zero-diff check, and never fix unrelated failures.

## Migration Plan

Land the groups in the order given in tasks.md. Each group is independently
revertible by reverting its commit and re-synthesizing. Record before and after
timings for each group in `backlog/archive/docs/faster-builds-and-modular-projenrc/timings.md`
with `/usr/bin/time -l`, on the same machine and in a clean worktree. There is
no data migration. The developer-visible change is the non-blocking `release`
default, which is documented in `AGENTS.md` and `projen/README.md`.

## Open Questions

- **npm publish concurrency within a dependency layer** (currently 4). Raise it,
  or move to ready-as-dependencies-finish scheduling, only after checking
  registry rate limits.
- **Committing the Bun test timings file.** Commit it if CI sharding is added
  later.
- **Bun's `publishConfig` folding.** Check whether reading `publishConfig` from
  the post-prepack manifest makes the manual rewrite in `projen/tasks/publish.ts`
  unnecessary.
