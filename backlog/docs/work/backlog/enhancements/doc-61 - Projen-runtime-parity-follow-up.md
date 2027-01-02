---
id: doc-61
title: Projen runtime parity follow-up
type: other
created_date: '2026-12-11T22:43:47Z'
updated_date: '2027-01-02T05:30:19Z'
---
> Imported supporting material for [TASK-79](../../../../tasks/task-79%20-%20Projen-runtime-parity-follow-up.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

---
status: backlog
created: 2026-12-01
specs: none
---

# Projen runtime parity follow-up

## Scope

This plan tracks the work intentionally deferred from the completed
[Projen task pruning audit](../../../../archive/docs/history/documents/enhancements/doc-48%20-%20Projen-task-pruning.md).

## Runtime parity checks

- Compare AppKit and Bun development behavior with `dev:watch`, including
  server restarts, workspace-package edits, client HMR, one-shot execution, and
  process-tree shutdown.
- Build an isolated fixture for Projen's native release APIs and compare exact
  versioning, annotated tags, immutable npm and Python artifacts, trusted
  publishing, publication recovery, and public artifact verification.

## Capability decisions

- Decide whether UI bundle-size and shared-core diagnostics belong in the
  published Projen package or repository scripts.
- Review continued use of dependency-aware `test:focused` and `test:changed`.
- Review generated release notes, the GitHub Actions watcher, per-release tag
  selections, and optional demo deployment. TASK-162 removed local npm/devpi
  publication.

Retain each capability until its replacement has runtime parity or an explicit
removal decision records the accepted behavior change.
