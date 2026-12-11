---
id: doc-127
title: 2026-12-03-faster-builds-and-modular-projenrc - proposal
type: other
created_date: '2026-12-11T22:44:35Z'
updated_date: '2026-12-11T22:58:34Z'
---
> Imported supporting material for [TASK-7](../../../../tasks/task-7%20-%202026-12-03-faster-builds-and-modular-projenrc.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

Routine `build`, `check`, and `release` runs are slow, and most of that time is
serial waiting rather than real work. Measured in a clean worktree (2026-12-02,
Bun 1.4.4, projen 0.105.14): synthesis takes about 3 s, but `build` then runs
`compile` (93 s cold, 35 s warm), three ESLint passes in series (16 + 39 + 20 s),
`py:lint` (28 s wall for 3.5 s CPU), `test:unit` (75-80 s in one process), and
`test:integration` (46 s wall for 10 s CPU), one after another. That adds up to
roughly 5-6 minutes. On top of that, the first failure hides every later result.
`release` repeats ESLint, runs an LLM release-notes call before tagging, and then
blocks until the whole remote GitHub Actions run finishes. That run is a serial
chain that ends with docs deployment and publication verification.

The `.projenrc.ts` entry point is a flat 1,691-line file. About 44 nearly
identical package blocks make up most of it, along with duplicated literals,
inconsistent section banners, and little JSDoc. It is hard to review, and
behavior that belongs in the generator stays stuck in it.

Auto-generated barrels and workspace syncing stay in place. The aim is to make
them, and everything around them, cheaper.

## What Changes

- Run independent validation lanes (type-check, lint, unit tests, integration
  tests, Python lint and tests) concurrently with Bun-native concurrency, and
  report every lane's result instead of stopping at the first failure.
- Run ESLint as one Projen-native invocation with a persistent content cache,
  replacing the hand-built three-step reset. Drop the duplicate Prettier pass
  that ESLint runs.
- Run `bun test` with worker parallelism and recorded per-file timings. Evaluate
  replacing the custom `test:changed` detection with Bun's native
  `bun test --changed`.
- Stop `py:lint` from re-syncing the uv environment on every ruff call.
- Make type-checking incremental, and fold the five separate package compile
  lifecycles into the single root `tsc --build` where possible.
- Keep barrels, codegen, Python bindings, and the Python runtime bundle generated
  automatically during synthesis. Make each one skip work and skip writes when
  its inputs are unchanged, and build each artifact once per run instead of up
  to three times.
- Limit stale-binding cleanup to recorded workspace packages. Today it walks the
  whole repository, ignoring `.gitignore`, and can delete `_generated/node`
  directories inside agent worktrees under `.claude/worktrees/`. Exclude agent
  worktree trees from Git, Prettier, and AI-SLOP Detector.
- Remove places where the repository fights Projen: double ownership of
  `package.json` scripts (`addTask` together with `setScript`), synthesis-time
  side effects outside Projen's file model (branding assets), editable sticky
  VS Code settings, and the full synthesis that runs every time the folder opens.
- **BREAKING (developer workflow):** `release` returns after the tag is pushed
  and prints the GitHub Actions run URL. Watching the remote run becomes opt-in
  through a flag. Release validation runs ESLint once, without the extra
  `eslint:fix` pass. Release-note generation no longer sits on the critical path
  before tagging. `bump` synthesizes once.
- Shorten the remote release critical path. Publication verification no longer
  waits for docs deployment. The single `build-release` job splits into
  concurrent npm, Python, and docs jobs.
- Split `.projenrc.ts` into a native `projenrc/` module directory, grouped by
  concern. Replace the repeated package blocks with typed package specs. Move
  generic logic (the AI-SLOP Detector config mirror, the Vitest file pairing,
  the Python indentation helper) into `@dbx-tools/projen`. Add consistent JSDoc
  and section structure.

## Capabilities

### New Capabilities

- `build-pipeline`: what developers and CI get from `build`, `check`, `test`,
  and synthesis. This covers concurrent lane execution, complete failure
  reporting, incremental type-check and lint, generated-artifact freshness
  without redundant writes, and safe cleanup boundaries.
- `release-pipeline`: what `bump` and `release` do locally and remotely. This
  covers single validation, non-blocking completion, release-note timing, and
  the remote job dependency order.
- `projen-configuration`: how the root Projen definition is organized and
  validated. This covers modular `projenrc/` sources, typed package
  declarations, a type-checked and linted configuration, and a byte-identical
  synthesis contract for restructuring.

### Modified Capabilities

None. `backlog/docs/specs/` has no existing capabilities.

## Impact

- **Configuration:** `.projenrc.ts`, plus a new `projenrc/` directory.
- **Generator** (`projen/src/`): `project-js.ts` (ESLint, test, and compile
  lifecycle), `barrels.ts`, `module-exports.ts`, `codegen.ts`,
  `python-node-bindings.ts`, `python-node-runtime.ts`, `project-py.ts` (py:lint),
  `packages.ts`, `vscode.ts`, `release.ts`. New AI-SLOP Detector config component.
- **Tasks** (`projen/tasks/`): `release.ts`, `bump.ts`, `test-workspace.ts`,
  `sync.ts`. New `graphiti-verify-tag.ts`.
- **Generated files:** `.projen/tasks.json`, `.github/workflows/release.yml`,
  `.eslintrc.json`, `tsconfig*.json`, `.gitignore`, `.prettierignore`,
  `.slopconfig.yaml`, `.vscode/*`.
- **Docs:** `AGENTS.md` (release and validation guidance), `projen/README.md`
  (task and release reference). The README also describes the verifier and docs
  ordering in the opposite order from the code, which needs reconciling.
- **No runtime package API changes.** Published package contents must stay
  byte-identical except for version metadata.
