---
id: doc-233
title: 2026-12-11-support-request-scoped-mastra-tools - tasks
type: other
created_date: '2026-12-11T22:45:53Z'
updated_date: '2026-12-11T22:59:04Z'
---
> Imported supporting material for [TASK-21](../../../../tasks/task-21%20-%202026-12-11-support-request-scoped-mastra-tools.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

## 1. Native dynamic-tool composition

- [x] 1.1 Expand the plugin-aware tools callback type to return Mastra's owned static-or-dynamic tools contract, compose ambient tools without mutating shared state, and verify exported type fixtures compile.
- [x] 1.2 Feed request-resolved tools into the existing Code Mode resolver while preserving static approval validation and registration logging; verify focused static, dynamic, and Code Mode tests pass.
- [x] 1.3 Add concurrent request-context tests proving the setup callback runs once, the native resolver runs with each request, and resolved catalogs do not cross requests.

## 2. Consumer guidance and validation

- [x] 2.1 Document the plugin-aware native resolver pattern, resolver invocation semantics, approval storage requirement, and MCP catalog/auth/lifecycle ownership boundary; verify documentation examples typecheck through the package build.
- [x] 2.2 Run strict OpenSpec validation, focused AppKit-Mastra tests, package compile, and the repository scoped review; report unrelated failures without modifying their owners.

## Workflow follow-up

- Review the completed implementation before archiving the change.
