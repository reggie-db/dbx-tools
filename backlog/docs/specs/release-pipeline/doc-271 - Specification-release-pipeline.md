---
id: doc-271
title: Specification - release-pipeline
type: specification
created_date: '2026-12-11T22:46:20Z'
updated_date: '2027-01-02T19:26:40Z'
---
# release-pipeline Specification

## Purpose

Defines what `bump` and `release` do locally and in GitHub Actions. It covers
how validation gates a release, when the local command returns, and the
dependency order of remote publication, docs, and verification jobs.

## Requirements

### Requirement: Release validation runs each gate once
Local release validation SHALL run each validation gate (lint, Python checks, unit and integration tests, docs checks) exactly once per release attempt. It MUST NOT run a separate auto-fix lint pass before validation.

#### Scenario: Single lint pass
- **WHEN** `bun run release` validates locally
- **THEN** lint runs once, and no `lint:fix` step modifies sources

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

### Requirement: Public registries are the only publication targets
Releases SHALL publish npm packages only to public npm and Python distributions only to PyPI, and only from the tag-triggered workflow. The local release command MUST NOT detect, configure, or upload to another registry. GitHub release assets are copies of the published registry files.

#### Scenario: Local registry configured
- **GIVEN** a developer machine whose npm or uv configuration points at a loopback registry
- **WHEN** `bun run release` succeeds
- **THEN** no package is uploaded from that machine, and the tag-triggered workflow publishes the release

### Requirement: GitHub release assets match the published files
With `releaseAssets` enabled, `release-assets` SHALL run only after every selected publisher succeeds. It SHALL attach every public package file from the selected ecosystems and no other assets, preserving the original names and the exact bytes published to npm or PyPI. It MUST NOT wait for a registry to serve a version. The release SHALL remain a draft until all asset names and digests match. The workflow MUST NOT replace or delete published assets.

#### Scenario: Publication is incomplete or disabled
- **GIVEN** a tag with `--publish none` or a failed or skipped build or publisher for a selected ecosystem
- **WHEN** the workflow evaluates `release-assets`
- **THEN** it creates no GitHub release

#### Scenario: A build artifact differs from the registry file
- **GIVEN** every selected publisher succeeded and a build artifact differs from the npm `dist.integrity` SHA-512 or PyPI SHA-256 digest
- **WHEN** the job prepares the draft
- **THEN** it downloads and verifies the registry file before uploading it instead of the build artifact

#### Scenario: A registry does not serve a published file yet
- **GIVEN** every selected publisher succeeded and a registry does not serve a file
- **WHEN** the job checks that registry once
- **THEN** it attaches the build artifact from the first run attempt without waiting, and fails at once if a later attempt rebuilt the artifact

#### Scenario: Recovery or backfill for an existing tag
- **GIVEN** the original build artifacts or, after expiry, the registry files
- **WHEN** `release:assets` creates or resumes a draft without rebuilding
- **THEN** it uploads missing files, replaces differing files, and verifies the full asset set before publishing

#### Scenario: Rerun on a published release
- **GIVEN** a published GitHub release for the tag
- **WHEN** `release:assets` runs again
- **THEN** it skips matching files, adds missing files if permitted, and fails on an unexpected name or different digest without replacing or deleting any asset

### Requirement: Release safety invariants are preserved
Speed changes SHALL preserve the existing release guarantees: fast-forward-only `main`, a synchronized annotated tag, idempotent staged publication with content-digest checks, npm provenance, and the `--no-validation` and `--ci-validation` semantics.

#### Scenario: Non-fast-forward main
- **GIVEN** a local `main` that cannot fast-forward to the remote
- **WHEN** `bun run release` runs
- **THEN** it fails before validation, without creating a merge commit or tag
