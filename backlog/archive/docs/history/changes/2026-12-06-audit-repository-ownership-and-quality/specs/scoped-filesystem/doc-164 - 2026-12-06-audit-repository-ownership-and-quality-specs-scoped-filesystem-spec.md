---
id: doc-164
title: >-
  2026-12-06-audit-repository-ownership-and-quality -
  specs/scoped-filesystem/spec
type: specification
created_date: '2026-12-11T22:45:03Z'
updated_date: '2026-12-11T22:58:45Z'
---
> Imported supporting material for [TASK-11](../../../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Protects OS-scoped filesystem roots and the last usable directory contents
during materialization and replacement failures.

## ADDED Requirements

### Requirement: OS-scoped roots cannot escape their selected base

Home/temp filesystem factories SHALL resolve requested roots within their selected
OS base and reject parent traversal that escapes it. Existing supported leading
separator/home-marker normalization SHALL not make traversal acceptable.

#### Scenario: Traversal and ordinary descendants

- **WHEN** a caller supplies `../escape` or a nested parent escape
- **THEN** root creation fails before reading, writing, or deleting outside the base
- **AND** ordinary nested roots and names beginning with `..` remain valid

### Requirement: Failed directory publication preserves the prior tree

Directory rebuild SHALL materialize a replacement before replacing the stable
tree and restore the prior tree if publication fails. Documentation SHALL state
that readers may observe the rename gap; it SHALL not promise gap-free atomic
directory replacement.

#### Scenario: Replacement cannot be published

- **GIVEN** an existing stable tree and a successfully returned materializer
- **WHEN** replacement publication fails
- **THEN** the failure is reported and the previous stable contents remain available

#### Scenario: Concurrent rebuilds share the existing publication lock

- **WHEN** two callers rebuild the same stable root
- **THEN** publication uses the existing owner lock rather than interleaving replacement steps
