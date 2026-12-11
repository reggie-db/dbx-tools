---
id: doc-128
title: 2026-12-03-faster-builds-and-modular-projenrc - specs/build-pipeline/spec
type: specification
created_date: '2026-12-11T22:44:36Z'
updated_date: '2026-12-11T22:58:35Z'
---
> Imported supporting material for [TASK-7](../../../../../../tasks/task-7%20-%202026-12-03-faster-builds-and-modular-projenrc.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Defines what developers and CI can rely on from the workspace `build`, `check`,
`test`, and synthesis tasks: complete validation coverage, concurrent execution
of independent work, and generated artifacts that stay fresh without redundant
rebuilds or writes.

## ADDED Requirements

### Requirement: Build keeps full validation coverage
The `build` and `check` tasks SHALL keep running synthesis, type-checking, ESLint, Python lint, unit tests, integration tests, and Python tests. Making them faster MUST NOT drop any validation lane from these tasks.

#### Scenario: Full build covers every lane
- **WHEN** a developer runs `bun run build`
- **THEN** synthesis, type-check, ESLint, Python lint, unit, integration, and Python test lanes all execute

### Requirement: Independent lanes run concurrently
Validation lanes that neither read nor write each other's outputs SHALL run concurrently. Wall-clock time for a full build SHALL be closer to the slowest lane than to the sum of all lanes.

#### Scenario: Lanes overlap in time
- **WHEN** `bun run build` runs on a warm checkout
- **THEN** ESLint, unit tests, integration tests, and Python lanes start before type-check finishes, unless a lane documents a dependency on compile output

### Requirement: Every lane failure is reported
When one validation lane fails, the task SHALL still finish the other lanes. It SHALL then report every failing lane, and exit non-zero if any lane failed.

#### Scenario: Lint and unit failures both surface
- **GIVEN** an ESLint error in `packages/js/node` and a failing unit test
- **WHEN** `bun run test` runs
- **THEN** the output identifies both failures, and the task exits non-zero

#### Scenario: Later ESLint scopes are still checked
- **GIVEN** an ESLint error in one package directory
- **WHEN** the ESLint lane runs
- **THEN** errors in all other linted directories are also reported in the same run

### Requirement: Lint reruns are incremental
ESLint SHALL reuse results for unchanged files between local runs, using a content-based cache in a gitignored location. Release validation SHALL run ESLint without a reused cache.

#### Scenario: Warm lint run
- **GIVEN** a successful ESLint run and no source changes
- **WHEN** the ESLint lane runs again locally
- **THEN** it completes substantially faster than the cold run and reports the same result

#### Scenario: Release lint ignores cache
- **WHEN** `release` validation runs ESLint
- **THEN** every linted file is evaluated without results from a prior cache

### Requirement: Formatting is evaluated once per file
TypeScript sources SHALL be format-checked by exactly one tool per validation run. The repository SHALL provide a non-mutating format check that covers non-TypeScript files the formatter owns.

#### Scenario: No duplicate formatting pass
- **WHEN** the ESLint lane runs
- **THEN** it does not re-run the formatter's full rule set over TypeScript files that the format check already covers

### Requirement: Type-check reruns are incremental
Type-checking SHALL persist incremental build state, so a rerun with no source changes skips re-checking unchanged projects.

#### Scenario: Warm compile
- **GIVEN** a completed `compile` and no source changes
- **WHEN** `compile` runs again
- **THEN** it completes in a small fraction of the cold time

### Requirement: Generated artifacts stay automatic
Synthesis SHALL continue to regenerate package barrels, export maps, codegen output, Python Node bindings, and workspace sync state automatically. A developer MUST NOT need to run a separate manual step to keep them current.

#### Scenario: New module gets a barrel entry
- **WHEN** a developer adds a module under a package's `src` directory and runs synthesis
- **THEN** the package entrypoint and export map include the new module

### Requirement: Generators skip unchanged work
Each generator SHALL skip regeneration when its inputs are unchanged. It SHALL NOT rewrite an output file whose content would be identical. Each generated artifact SHALL be produced at most once per task run.

#### Scenario: No-op synthesis leaves mtimes alone
- **GIVEN** a synthesized checkout with no input changes
- **WHEN** synthesis runs again
- **THEN** no generated barrel, codegen, binding, runtime bundle, or branding asset file has its modification time changed

#### Scenario: Runtime bundle built once per build
- **WHEN** `bun run build` runs
- **THEN** the Python Node runtime bundle is built at most once, and later freshness checks compare against that result

### Requirement: Generated cleanup stays within workspace packages
Removal of stale generated directories SHALL only target directories inside recorded workspace packages. It SHALL NOT descend into gitignored or agent-owned trees such as `.claude/`, `.scratch/`, `.tmp/`, or nested worktrees.

#### Scenario: Agent worktree is untouched
- **GIVEN** a nested worktree under `.claude/worktrees/` that contains a `_generated/node` directory
- **WHEN** synthesis or `python-node-bindings` runs in the main checkout
- **THEN** the nested directory still exists and is unchanged

### Requirement: Scanners skip agent and scratch trees
Formatting, AI-SLOP Detector review, and Git status SHALL ignore agent worktree trees such as `.claude/worktrees/`, in addition to the existing scratch and build trees. Project-level agent settings outside those trees SHALL remain trackable.

#### Scenario: Slop review skips agent copies
- **GIVEN** files under `.claude/worktrees/`
- **WHEN** `bun run slop:review` runs
- **THEN** no finding references a path under `.claude/`

### Requirement: Python lint does not resync per command
Python lint SHALL NOT re-synchronize the uv environment separately for each lint command within a run.

#### Scenario: Lint after sync
- **GIVEN** a synchronized Python environment
- **WHEN** `py:lint` runs
- **THEN** both the ruff check and the ruff format check run without triggering a uv environment sync

### Requirement: Opening the workspace does not synthesize
Opening the repository in VS Code SHALL NOT trigger a full Projen synthesis. Generated editor settings SHALL be fully owned by the Projen definition.

#### Scenario: Folder open
- **WHEN** a developer opens the repository folder in VS Code
- **THEN** no synthesis process starts automatically
