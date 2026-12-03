# Tasks

## 1. Baseline

- [ ] 1.1 Run `bunx projen` on the branch base and record the list of generated files and their hashes under `.tmp/engine-reuse-baseline/`. These hashes are the reference for every later diff. Verify: the baseline file list is non-empty and `git status` is clean after synthesis.
- [ ] 1.2 Add unit tests that pin the engine's `toPosix` and `PackageIdentifier` behavior on every input shape found in the engine call sites (scoped and unscoped names, nested member paths). Verify: `bun test projen/test` passes.

## 2. Core and shared-core helpers (D7)

- [ ] 2.1 Export the public npm registry URL constant from `@dbx-tools/core`. Replace the two private copies in `project-utils.ts` and `dependency-resolver.ts`, and the engine constant in `release-context.ts` and its 4 call sites. Delete `PUBLIC_NPM_REGISTRY_URL`. Verify: `grep -rn "registry.npmjs.org" projen/src projen/tasks packages/js/node/core/src` returns only the core definition, and core plus engine tests pass.
- [ ] 2.2 Add a node-only digest helper to `@dbx-tools/core` (strings, buffers, files; sha256 and sha512) with tests. Migrate the 9 engine call sites. Verify: `grep -n "createHash" projen/src projen/tasks` returns nothing, and `bun test packages/js/node/core projen/test` passes.
- [ ] 2.3 Add `writeFileIfChangedSync` to the core file module with tests (it returns whether it wrote). Migrate `codegen.ts` and `_python-node-bindings-generator.ts`. Verify: running `bunx projen` twice leaves the mtimes of the generated codegen and binding files unchanged.
- [ ] 2.4 Export an uncached git runner from core next to the private cached `gitCommand`, with tests. Migrate the git spawns in `projen/tasks/release*.ts`, `tasks/python-sync.ts`, `workspace-validation.ts`, and `workspace-manifest.ts`. Verify: release dry-run tests and `projen/test` pass, and `gitRemoteUrl` still caches.
- [ ] 2.5 Move npm package-name parsing into `@dbx-tools/shared-core` with tests. Replace `projectJs.PackageIdentifier` at all 19 call sites, including `projenrc/`, with no re-export. Verify: `grep -rn "PackageIdentifier" projen projenrc` returns nothing, and the pinned tests from 1.2 pass against the new owner.
- [ ] 2.6 Add `indent` to shared-core `string-utils` beside `dedent`. Replace `templates.ts` `indentBlock`, delete `templates.ts` if it becomes empty, and update the 14 call sites. Verify: `projenrc/python-graphiti-patches.ts` produces identical patch text (compare the synced Graphiti sources with `graphiti:python-sync:check`).
- [ ] 2.7 Add `@dbx-tools/shared-fs` to the engine dependencies in `projen/.projenrc.ts`, replace the engine `toPosix` with the shared-fs export, and delete the local copy. Verify: the 1.2 tests pass, and `bun run version:check` and `bun run bun-lockfile -- --check` succeed.
- [ ] 2.8 Switch `projenrc/branding.ts` to core `spawnSync` with `bunExecutable`. Verify: branding assets regenerate on `bunx projen` with no diff.
- [ ] 2.9 Regenerate the core and shared-core barrels and API docs. Document each new export with JSDoc. Verify: `bun run docs:check-source` and `bun run docs:link-check` pass, and the generated diff against the 1.1 baseline is limited to core barrels and docs.

## 3. Engine package declarations (D1)

- [ ] 3.1 Add the exported `DBXToolsPackageSpec` and `DependencyGroups` types and the `packages` root option. Apply constructor-consumed fields during discovery and the remaining fields after the tag mixins. Add the engine-added Vitest dev dependency for `vitestFiles`. Verify: new `projen/test/packages.test.ts` cases cover a name override, a publishable override, Vitest files, workspace and catalog dependencies, lifecycle steps, and bins and exports.
- [ ] 3.2 Validate declarations at construction: unknown path, duplicate path, unknown workspace dependency or peer. Resolve extra members through `readPackageManifest`. Verify: tests assert each error message names the declaration and the bad value, and an extra-member dependency resolves to `workspace:*`.
- [ ] 3.3 Extend `external-project.test.ts` with a consumer that declares two packages through `packages` and no `resolvePackageOptions`. Verify: the test passes and asserts the generated manifests.
- [ ] 3.4 Document the `packages` option in `projen/README.md`, including that `resolvePackageOptions` is reserved for dynamic cases. Verify: `bun run docs:link-check` passes.

## 4. Engine lint, format, and root options (D2, D3)

- [ ] 4.1 Add `formatPaths` and create `format` and `format:check` in the engine. Verify: an external-project test asserts that both tasks exist and cover `.` by default, and that `format:check` appears in the `test` lane command.
- [ ] 4.2 Auto-include `projenrc/` in the ESLint dirs and root tsconfig when the folder exists. Add `eslintMaxOldSpaceMb` for `eslint` and `eslint:fix`. Verify: an external-project test with a `projenrc/x.ts` file shows it in the ESLint command and the root tsconfig include, and a test without the folder shows neither.
- [ ] 4.3 Add `bumpSteps` and `ignorePatterns`, and the default agent-tool ignore group (`.claude/worktrees/`, `.claude/settings.local.json`, `.codex/`, `.kanna/`). Verify: an external-project test asserts the `.gitignore` and `.slopconfig.yaml` entries and the `bump` task steps.
- [ ] 4.4 Confirm the field name for pnpm `allowBuilds` in `DBXToolsPNPMWorkspaceOptions`, adding it if it is missing. Verify: a test passes an allowance through `pnpmOptions` and asserts `pnpm-workspace.yaml`.
- [ ] 4.5 Export `DBXToolsRootProject` with `pnpmWorkspace` and a non-optional `rootTsconfig.config`. Verify: `bun run compile` passes with a `projenrc` module that uses both without `?.` or `!`.
- [ ] 4.6 Make `SlopConfig` register the `slop:review` script. Verify: a test asserts that the script exists, and that no task with the same name exists (per the "Generated scripts have one owner" requirement).
- [ ] 4.7 Add a test that `scope` is derived from a scoped `name`. Record the result in the task notes so 6.1 can act on it. Verify: the test passes or documents the failing case.
- [ ] 4.8 Update `projen/README.md` for the new root options. Verify: `bun run docs:link-check` passes.

## 5. Engine release docs and Python sync (D4, D5)

- [ ] 5.1 Check whether `renderWorkflowSetup` already installs Node in the docs job. Then add `siteRoot` defaults to `ReleaseDocsOptions` (Node setup only if it is missing, Pages configuration, `artifactPath`). Verify: a release workflow test asserts the generated docs job steps for a minimal `siteRoot` configuration.
- [ ] 5.2 Remove the `releasePythonRoot` option. Have the release task read the Python root that `DBXToolsPythonWorkspace` records in `dbxToolsConfig`. Verify: the generated `release` task arguments are unchanged for this repository, and an external test without Python omits `--python-root`.
- [ ] 5.3 Change `PythonSourceSyncOptions.replace` to a typed patch list with `description` and `count`. Implement per-entry counting and duplicate rejection in `tasks/python-sync.ts`. Verify: python-sync tests cover a stale patch (the error names the description), a count mismatch, and duplicate find text failing at synthesis.
- [ ] 5.4 Add `sync[].upstream`, which generates the pip source string and a `<package>:python-sync:verify-tag` task backed by an engine-shipped script through `taskCommand()` that peels annotated tags. Verify: unit tests with a stubbed git runner cover lightweight, annotated, and moved tags.
- [ ] 5.5 Accept bare package strings in `nodeBindings`, and default `modules` to `["bindings"]` when that namespace exists. Verify: binding generator tests cover both paths, and generated bindings for `shared-model` and `shared-graphiti` show no diff against the 1.1 baseline.
- [ ] 5.6 Default `requiresPython` from `ruffTarget`. Verify: a test with only `ruffTarget: "py311"` produces `>=3.11`.
- [ ] 5.7 Document the release docs and Python sync options in `projen/README.md`. Verify: `bun run docs:link-check` passes.

## 6. Repository migration

- [ ] 6.1 Rewrite `.projenrc.ts` and `projenrc/packages/*.ts` to use `packages`.
  - Convert the specs to path keys and dependency groups.
  - Drop the `tag` fields and the explicit `vitest` dev dependencies where `vitestFiles` is set.
  - Convert the model-gateway and tunnel lifecycle execs to `preCompile` and `postCompile`, keeping only the tunnel `assets/tsconfig.json` in `configure`.
  - Delete `projenrc/package-spec.ts` and the `resolvePackageOptions` callback.
  - Remove `scope` if 4.7 proved it redundant.

  Verify: `bunx projen` and a generated-file diff against the 1.1 baseline show only the Vitest dependency placement and the core barrel and docs changes from group 2.
- [ ] 6.2 Replace `projenrc/lint.ts` with `formatPaths` and `eslintMaxOldSpaceMb: 8192` in `.projenrc.ts`. Remove the manual root tsconfig `addInclude`. Verify: the generated `format`, `format:check`, and `eslint` task definitions in `.projen/tasks.json` match the baseline.
- [ ] 6.3 Move the `isolated-vm` and `onnxruntime-node` allowances into `pnpmOptions`, and delete `configureCatalog`. Type `CATALOG` and `PNPM_OVERRIDES` with the exported engine types instead of `satisfies Record`. Verify: `pnpm-workspace.yaml` matches the baseline.
- [ ] 6.4 In `projenrc/repository.ts`, drop the agent-tool ignores now owned by the engine and the redundant Prettier ignores. Pass the remaining repository ignores through `ignorePatterns`. Verify: `.gitignore`, `.prettierignore`, and `.slopconfig.yaml` contain the same effective patterns as the baseline (order-insensitive comparison).
- [ ] 6.5 In `projenrc/tasks.ts`, move the `bump` extension to `bumpSteps` and drop the hand-written `slop:review` script. Verify: `grep -n "tryFind" projenrc .projenrc.ts` returns nothing, and `bun run slop:review` runs.
- [ ] 6.6 Rewrite `projenrc/release.ts` to use `siteRoot` and only repository steps, typed with `satisfies release.ReleaseDocsOptions`. Remove `releasePythonRoot` from `.projenrc.ts`. Verify: `.github/workflows/release.yml` matches the baseline, apart from any intended step-order change recorded in 5.1.
- [ ] 6.7 In `projenrc/python.ts`:
  - Use the typed patch list, giving each Graphiti patch a description.
  - Use `upstream` with a single `commit`, collapsing `tagCommit` and `syncCommit` in `constants.ts`.
  - Use bare-string bindings.
  - Drop `workflowPythonVersion` and `lintPaths`.
  - Delete `projen/tasks/graphiti-verify-tag.ts`, and rename the old `graphiti:sync:verify-tag` callers to the generated task.

  Verify: `bun run graphiti:python-sync:check` and the generated verify-tag task both pass.

## 7. Repository policy out of the engine (D6)

- [ ] 7.1 Replace the hard-coded `graphiti:python-sync:check` lane with discovery of `*:python-sync:check` tasks. Verify: this repository's `test` lane command is unchanged, and an external test without Python sync shows no such lane.
- [ ] 7.2 Derive runner groups from package tags, with `docs/scripts/` supplied by the root. Verify: workspace-validation tests and this repository's generated validation commands match the baseline.
- [ ] 7.3 Make the `SharedCoreUsage` helper file list and test directory options supplied from `projenrc/`. Verify: `bun run shared-core:usage` output is unchanged, and a grep of `projen/src` for `packages/js/` and `docs/scripts` finds only documented defaults.
- [ ] 7.4 Remove `onnxruntime-node` from `DEFAULT_ALLOW_BUILDS`. Verify: an external-project test asserts that it is absent, and this repository's `pnpm-workspace.yaml` still allows it (from 6.3).

## 8. Final verification

- [ ] 8.1 Run one final `bunx projen`, then compare against the 1.1 baseline. Verify: every diff falls into a category listed in the proposal's Impact section.
- [ ] 8.2 Run `bun run build`, `bun run version:check`, and `bun run bun-lockfile -- --check`. Verify: all pass. Report any unrelated failures without fixing them.
- [ ] 8.3 Measure the size of `projenrc/` and the engine. Verify: `wc -l .projenrc.ts projenrc/**/*.ts` is at least 150 lines below the 1,488-line starting point, and record the before and after counts in the change notes.
- [ ] 8.4 Update `AGENTS.md` where it describes package declarations or the `projenrc/` layout. Verify: `bun run docs:link-check` passes.

## Workflow follow-up

- Release notes for the next version must call out the BREAKING engine API changes (`replace` shape, `PackageIdentifier` move, `onnxruntime-node` default) and the new `format:check` and `projenrc/` linting behavior for external consumers.
- Archive this change after implementation with the OpenSpec archive workflow.
