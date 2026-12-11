---
id: TASK-7
title: 2026-12-03-faster-builds-and-modular-projenrc
status: Done
assignee: []
created_date: '2026-12-11T22:46:28Z'
updated_date: '2026-12-11T22:55:24Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/changes/2026-12-03-faster-builds-and-modular-projenrc/doc-125
    -
    Migration-source-metadata-openspec-changes-archive-2026-12-03-faster-builds-and-modular-projenrc.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-faster-builds-and-modular-projenrc/doc-126
    - 2026-12-03-faster-builds-and-modular-projenrc-design.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-faster-builds-and-modular-projenrc/doc-127
    - 2026-12-03-faster-builds-and-modular-projenrc-proposal.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-faster-builds-and-modular-projenrc/specs/build-pipeline/doc-128
    - 2026-12-03-faster-builds-and-modular-projenrc-specs-build-pipeline-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-faster-builds-and-modular-projenrc/specs/projen-configuration/doc-129
    -
    2026-12-03-faster-builds-and-modular-projenrc-specs-projen-configuration-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-faster-builds-and-modular-projenrc/specs/release-pipeline/doc-130
    -
    2026-12-03-faster-builds-and-modular-projenrc-specs-release-pipeline-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-faster-builds-and-modular-projenrc/doc-131
    - 2026-12-03-faster-builds-and-modular-projenrc-tasks.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-faster-builds-and-modular-projenrc/doc-132
    - 2026-12-03-faster-builds-and-modular-projenrc-timings.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source change was already archived. Done preserves that recorded disposition, including any documented deferred or waived acceptance.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 1.1 Record baseline timings in `timings.md` for `bunx projen`, `pre-compile`, `compile` (cold and warm), each ESLint root, `py:lint`, `test:unit`, `test:integration`, and `py:test`, plus peak RSS. Use `/usr/bin/time -l` in a clean worktree. Also record the current ESLint error list and the union of unit-test failures across three runs. Verify by checking that `timings.md` contains every row.
- [x] #2 1.2 Scope stale-binding cleanup in `projen/src/python-node-bindings.ts` to recorded Python package module directories, and remove the repository walk (D7). Add a test with a fixture tree containing `.claude/worktrees/x/.../_generated/node` that must survive synthesis and `python-node-bindings`. Verify that test plus `bun test projen/test` for bindings.
- [x] #3 1.3 Add `.claude/worktrees/` and `.claude/settings.local.json` through `project.gitignore` (D8). Verify that `git status` no longer lists `.claude/worktrees`, and that the generated `.prettierignore` and `.slopconfig.yaml` contain the entries.
- [x] #4 2.1 Change `watchGithubActions` to default to false, and print the tag-triggered run URL after push. Replace the 2-second poll loop with `gh run watch --exit-status` when watching (D10). Verify with updated `release-command` tests covering both the default and the watched path, and with `release --help` output.
- [x] #5 2.2 Remove the `eslint:fix` step from release validation. Verify with a release-command test asserting that the validation step list contains a single ESLint run and no fix pass.
- [x] #6 2.3 Start release-note generation concurrently with validation, await it before committing, and skip it when `--release-notes-text` or `--release-notes-file` is given. Verify with release-notes tests covering the supplied-notes and generated-notes paths.
- [x] #7 2.4 Make `bump` synthesize once (`projen/tasks/bump.ts:46-47`). If a second pass proves necessary, fix the `VERSION` load-order cause instead. Verify with a test that runs `bump` in a fixture and asserts that a following synthesis produces no diff.
- [x] #8 2.5 Update the Releases section of `AGENTS.md` and the release reference in `projen/README.md` for the non-blocking default and the watch flag. Verify with `bun run docs:link-check` and by regenerating `release --help` docs.
- [x] #9 3.1 Create `projenrc/constants.ts` and `projenrc/catalog.ts`, moving constants, catalog, pnpm overrides, and `allowBuild` with module JSDoc (D11). Verify that `bunx projen` followed by `git diff --exit-code` is clean.
- [x] #10 3.2 Add the `PackageSpec` type and `applyPackageSpecs()` in `projenrc/package-spec.ts`, failing on unknown workspace identifiers. Verify with a unit test for the unknown-identifier error.
- [x] #11 3.3 Move the shared, node, and cli/ui/demo package blocks into `projenrc/packages/*.ts` as `PackageSpec` data, with closures only for appkit, appkit-model-gateway, tunnel, ui, and cli. Verify that synthesis produces zero diff.
- [x] #12 3.4 Move the Python packages, Graphiti patch table (as typed `{ find, replace }`), Python tasks, release docs steps, docs tasks, dev commands, and branding into their modules. Move the inline `graphiti:sync:verify-tag` script to `projen/tasks/graphiti-verify-tag.ts`. Verify that synthesis produces zero diff.
- [x] #13 3.5 Add `projenrc/**/*.ts` to the root tsconfig include through the root tsconfig API, so the type-check and ESLint lanes cover the modules. Verify that a deliberate type error in a module fails `compile`, then revert it.
- [x] #14 3.6 Remove stale and duplicated comments, unify section banners, add JSDoc to every exported declaration and non-obvious constant, and reduce `.projenrc.ts` to construction, ordered `configureX(root)` calls, and `synth()`. Verify that synthesis produces zero diff and that `.projenrc.ts` is under about 150 lines.
- [x] #15 3.7 Document the `projenrc/` layout in `projen/README.md`, and add a one-line pointer in `AGENTS.md` Tooling. Verify with `bun run docs:link-check`.
- [x] #16 4.1 Add an AI-SLOP Detector config component to `@dbx-tools/projen` that mirrors the in-memory gitignore, and configure the repository overrides from `projenrc/`. Verify that the generated `.slopconfig.yaml` is unchanged apart from the new worktree entries, and that a generator unit test passes.
- [x] #17 4.2 Add a `vitestFiles` option to the TypeScript project that derives both the `vitest run` list and the `bun test --path-ignore-patterns` list, and replace the five hand-paired blocks. Verify that `.projen/tasks.json` is unchanged and a generator test passes.
- [x] #18 4.3 Replace `pythonBlock` with a generator-owned indentation helper. Verify that synthesis produces zero diff.
- [x] #19 4.4 Remove the duplicate `addTask` for `dbx`, `dbx-tools`, and `slop:review`, keeping the direct scripts (D9). Verify with a repository policy test asserting that no task name equals a directly set script name.
- [x] #20 4.5 Make branding assets Projen-owned or write-on-diff, and remove the ui/appkit pre-compile duplicate (D6). Verify that a no-op synthesis leaves the branding asset mtimes unchanged.
- [x] #21 4.6 Drop the `EditableVsCodeSettings` merge, and stop the folder-open task from running a full synthesis (D9). Verify that `.vscode/settings.json` is fully generated and the folder-open task no longer invokes synthesis.
- [x] #22 5.1 Replace the `eslintTask.reset()` split with native `dirs`, plus `commandOptions.extraArgs` for a content cache in `.tmp/eslint/` (D2). Measure cold and warm time and peak RSS against the baseline. If RSS is unacceptable, apply the D2 fallback. Verify that all three former roots report errors in one run, that the warm run is faster, and that the results are in `timings.md`.
- [x] #23 5.2 Set `prettier: false` on the ESLint component, add a `format:check` task over explicit source roots, and narrow `format` to the same roots. Verify that `format:check` flags a deliberately misformatted TS file and JSON file (then revert), and that ESLint no longer reports prettier rules.
- [x] #24 5.3 Make release validation run ESLint without a reused cache. Verify with a release-command test asserting the cache directory is cleared or bypassed.
- [x] #25 6.1 Add a `py` lane task (`py:sync`, then `uv run --no-sync` ruff check, ruff format check, and pytest), and change `py:lint` to `--no-sync` (D4). Verify that `py:lint` wall time drops in line with its CPU time, as recorded in `timings.md`.
- [x] #26 6.2 Add `--parallel` and local `--timings`/`--update-timings` to `test:unit` (D3). Verify across three runs that the failure set is within the baseline union, and record the timings.
- [x] #27 6.3 For each lane, confirm it reads no compile outputs and writes paths disjoint from the other lanes, including the docs checks. Record the result in `design.md` D1. Verify by running each lane alone after `bunx projen clean`-equivalent removal of `lib/`, `dist/`, and `*.tsbuildinfo`.
- [x] #28 6.4 Make `test` a single `bun run --parallel --no-exit-on-error` step over the lanes, and make `build` run `compile` concurrently with them (D1). Provide a sequential fallback switch. Verify that a seeded lint error and a seeded unit failure both appear in one run with a non-zero exit (then revert), and record the wall time.
- [x] #29 6.5 Compare the Bun-test file selection in `test-workspace.ts` with `bun test --changed` on three sample diffs, and replace the custom selection if the two match (D3). Verify with recorded file lists for each diff.
- [x] #30 6.6 Update `AGENTS.md` Validation and `projen/README.md` task reference for the lanes, the sequential fallback, and `format:check`. Verify with `bun run docs:link-check`.
- [x] #31 7.1 Enable `incremental` with `tsBuildInfoFile` under `.tmp/tsbuildinfo/` for the generated package tsconfigs (D5). Verify that a warm `compile` with no changes runs in a small fraction of cold time, as recorded in `timings.md`.
- [x] #32 7.2 Fold the demo, appkit-model-gateway, tunnel, ui/appkit, and projen lifecycles into pre-compile steps, one root `tsc --build`, and post-compile steps. Verify that `.projen/tasks.json` `compile` has a single `tsc --build`, the build outputs match the baseline, and the timing is recorded.
- [x] #33 8.1 Content-hash the codegen input and generator version, skip ts-to-zod on a match, and write only on diff. Replace the static `typescript` import in `vscode.ts` with `Bun.JSONC.parse`. Verify that a no-op synthesis leaves the codegen output mtime unchanged and a codegen test passes.
- [x] #34 8.2 Fingerprint the Python runtime bundle inputs, remove its pre-compile build, and make `python-node-runtime:check` compare the fingerprint and content. Verify that `bun run build` builds the bundle at most once (count the `Bun.build` invocations in the log) and that the check still fails on a seeded stale bundle.
- [x] #35 8.3 Unify the public-module predicate across `barrels.ts`, `packages.ts`, and `project-js.ts`, and memoize module parsing per run. Verify that the barrel tests pass and synthesis produces zero diff.
- [x] #36 9.1 Make `verify-publications` need only the npm and PyPI publish jobs. Verify with a release-workflow generation test asserting the `needs` list.
- [x] #37 9.2 Split `build-release` into `build-npm`, `build-python`, and `build-docs` jobs with artifact hand-off, and add a Bun install cache. Verify that the generated `release.yml` passes the workflow tests and that a structural test asserts the job graph.
- [x] #38 9.3 Correct the verifier and docs ordering description in `projen/README.md`. Verify with `bun run docs:link-check`.
- [x] #39 10.1 Re-run the full baseline set from 1.1 in a clean worktree, and add an after column to `timings.md`. Verify that cold `build` is under 2 minutes, warm `build` is under 1 minute, and the failure sets are within the baseline.
- [x] #40 10.2 Run `bunx projen`, `bun run version:check`, and `bun run bun-lockfile -- --check`, and confirm `git status` shows only intended changes. Verify that the command output is clean.
<!-- AC:END -->
