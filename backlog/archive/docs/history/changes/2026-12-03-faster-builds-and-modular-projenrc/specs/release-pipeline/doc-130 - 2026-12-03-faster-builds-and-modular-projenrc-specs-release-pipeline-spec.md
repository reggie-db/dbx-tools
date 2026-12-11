---
id: doc-130
title: 2026-12-03-faster-builds-and-modular-projenrc - specs/release-pipeline/spec
type: specification
created_date: '2026-12-11T22:44:37Z'
updated_date: '2026-12-11T22:58:35Z'
---
> Imported supporting material for [TASK-7](../../../../../../tasks/task-7%20-%202026-12-03-faster-builds-and-modular-projenrc.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Defines what `bump` and `release` do locally and in GitHub Actions. It covers
how validation gates a release, when the local command returns, and the
dependency order of remote publication, docs, and verification jobs.

## ADDED Requirements

### Requirement: Release validation runs each gate once
Local release validation SHALL run each validation gate (ESLint, Python checks, unit and integration tests, docs checks) exactly once per release attempt. It MUST NOT run a separate auto-fix lint pass before validation.

#### Scenario: Single ESLint pass
- **WHEN** `bun run release` validates locally
- **THEN** ESLint runs once, and no `eslint:fix` step modifies sources

### Requirement: Release validation gates run concurrently
Independent release validation gates SHALL run concurrently. All of them SHALL complete and report before the release commit and tag are created.

#### Scenario: Validation failure blocks the tag
- **GIVEN** one failing validation gate
- **WHEN** `bun run release` runs
- **THEN** every gate's result is reported, and no release commit or tag is created

### Requirement: Release returns after the tag is pushed
After it pushes the release commit and tag, `release` SHALL print the GitHub Actions run URL and exit successfully, without waiting for remote jobs. An explicit watch option SHALL restore blocking until the remote run finishes, and SHALL exit non-zero if the run fails.

#### Scenario: Default release
- **WHEN** `bun run release` succeeds locally
- **THEN** it exits after the tag push and prints the run URL for the tag-triggered workflow

#### Scenario: Watched release
- **WHEN** `bun run release` runs with the watch option and a remote job fails
- **THEN** the command exits non-zero and identifies the failed job

### Requirement: Release notes stay off the critical path
Generating release notes SHALL NOT delay validation. Notes supplied with `--release-notes-text` or `--release-notes-file` SHALL be used without generating any. Generated notes SHALL be produced concurrently with validation, and SHALL be available before the tag is created.

#### Scenario: Supplied notes
- **WHEN** `bun run release --release-notes-file notes.md` runs
- **THEN** no release-note generation process starts

### Requirement: Bump synthesizes once
`bump` SHALL synchronize all generated versions with a single synthesis pass. Running synthesis again right after `bump` SHALL produce no file changes.

#### Scenario: Bump is idempotent
- **WHEN** `bun run bump` completes and synthesis runs once more
- **THEN** `git status` shows no additional changes

### Requirement: Verification does not wait for docs
The remote publication verification job SHALL depend only on the publication jobs it verifies, not on documentation deployment.

#### Scenario: Docs deploy slower than publish
- **GIVEN** npm and PyPI publication have completed and docs deployment is still running
- **WHEN** the release workflow schedules jobs
- **THEN** publication verification is eligible to start

### Requirement: Remote build artifacts are produced concurrently
The remote release workflow SHALL build npm package artifacts, Python distributions, and the documentation site in separate concurrent jobs. Each publish job SHALL consume only the artifacts it publishes.

#### Scenario: Python build independent of docs build
- **WHEN** the tag-triggered release workflow starts
- **THEN** the Python distribution build does not wait for the docs site build, and the docs site build does not wait for it

### Requirement: Release safety invariants are preserved
Speed changes SHALL preserve the existing release guarantees: fast-forward-only `main`, a synchronized annotated tag, idempotent staged publication with content-digest checks, npm provenance, and the `--no-validation` and `--ci-validation` semantics.

#### Scenario: Non-fast-forward main
- **GIVEN** a local `main` that cannot fast-forward to the remote
- **WHEN** `bun run release` runs
- **THEN** it fails before validation, without creating a merge commit or tag
