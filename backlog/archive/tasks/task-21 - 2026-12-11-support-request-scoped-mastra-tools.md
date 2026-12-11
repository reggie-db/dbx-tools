---
id: TASK-21
title: 2026-12-11-support-request-scoped-mastra-tools
status: Done
assignee: []
created_date: '2026-12-11T22:46:36Z'
updated_date: '2026-12-11T22:55:30Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/changes/2026-12-11-support-request-scoped-mastra-tools/doc-229
    -
    Migration-source-metadata-openspec-changes-archive-2026-12-11-support-request-scoped-mastra-tools.md
  - >-
    backlog/archive/docs/history/changes/2026-12-11-support-request-scoped-mastra-tools/doc-230
    - 2026-12-11-support-request-scoped-mastra-tools-design.md
  - >-
    backlog/archive/docs/history/changes/2026-12-11-support-request-scoped-mastra-tools/doc-231
    - 2026-12-11-support-request-scoped-mastra-tools-proposal.md
  - >-
    backlog/archive/docs/history/changes/2026-12-11-support-request-scoped-mastra-tools/specs/request-scoped-agent-tools/doc-232
    -
    2026-12-11-support-request-scoped-mastra-tools-specs-request-scoped-agent-tools-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-11-support-request-scoped-mastra-tools/doc-233
    - 2026-12-11-support-request-scoped-mastra-tools-tasks.md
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
- [x] #1 1.1 Expand the plugin-aware tools callback type to return Mastra's owned static-or-dynamic tools contract, compose ambient tools without mutating shared state, and verify exported type fixtures compile.
- [x] #2 1.2 Feed request-resolved tools into the existing Code Mode resolver while preserving static approval validation and registration logging; verify focused static, dynamic, and Code Mode tests pass.
- [x] #3 1.3 Add concurrent request-context tests proving the setup callback runs once, the native resolver runs with each request, and resolved catalogs do not cross requests.
- [x] #4 2.1 Document the plugin-aware native resolver pattern, resolver invocation semantics, approval storage requirement, and MCP catalog/auth/lifecycle ownership boundary; verify documentation examples typecheck through the package build.
- [x] #5 2.2 Run strict OpenSpec validation, focused AppKit-Mastra tests, package compile, and the repository scoped review; report unrelated failures without modifying their owners.
<!-- AC:END -->
