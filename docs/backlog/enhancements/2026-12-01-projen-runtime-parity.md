---
status: backlog
created: 2026-12-01
specs: none
---

# Projen runtime parity follow-up

## Scope

This plan tracks the work intentionally deferred from the completed
[Projen task pruning audit](../../archived/enhancements/2026-11-10-projen-task-pruning.md).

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
- Review local npm/devpi publication, generated release notes, the GitHub
  Actions watcher, per-release tag selections, and optional demo deployment.

Retain each capability until its replacement has runtime parity or an explicit
removal decision records the accepted behavior change.
