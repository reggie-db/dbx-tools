---
id: TASK-37
title: Code cleanup, library reuse, and package architecture plan
status: Done
assignee: []
created_date: '2026-12-11T22:46:43Z'
updated_date: '2026-12-11T22:55:37Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/documents/enhancements/doc-19 -
    Code-cleanup-library-reuse-and-package-architecture-plan.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was already archived. Done preserves its recorded historical disposition.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 F01: interoperable lock protocol and cross-runtime contention tests.
- [x] #2 F02: configured auth trust set and positive/negative origin cases.
- [x] #3 F03: typed Python Postgres SDK with real expiry/pagination fixtures.
- [x] #4 F04/F09: one Graphiti tool contract and native AppKit provider parity.
- [x] #5 F05/F06/F07/F08: external Projen construction, roots, credentials, and release-mode contracts.
- [x] #6 Start F18's packed consumer fixture with these fixes; do not defer it until after all generator refactoring.
- [x] #7 F20: public Better Auth migration import; retain migration-lock tests.
- [x] #8 F11: parser-backed HTML with the malformed-input fixture corpus.
- [x] #9 F12: framed SSE usage observation and accounting parity.
- [x] #10 F15: native/structured TOML with parsed-equivalence and restoration tests.
- [x] #11 F16: explicit native build workflow; keep root-only install behavior.
- [x] #12 F17: shared dependency-free Python binding placement helper; compare local and release output, Windows executable naming, and dependency mappings.
- [x] #13 F21/F23: native abort combination and generated SSL enum ownership.
- [x] #14 F10: replace process-global feature runtime state with plugin-owned instances. Test two apps with different policies/backends and shutdown of one while the other remains active; reuse existing `execution.run`.
- [x] #15 F14: generic docs/output hooks, actual configured Python roots, optional repository title policy, and declared extra tooling members.
- [x] #16 F18: finish isolated archive lifecycle coverage and supported Windows command fixes. Use `path.delimiter`; replace POSIX `find | grep` conditions; remove the task targeting missing `projen/tasks/demo.ts`.
- [x] #17 F19: narrow release-binary runtime and install-graph validation.
- [x] #18 F22/F25: remove obsolete private code and reconcile current docs and canonical instructions. Keep source READMEs as the docs-site input.
- [x] #19 F13: choose the Python YAML dependency/syntax policy, then implement shared config fixtures without compromising dependency-free imports.
- [x] #20 F24: define journal commit/retry/replay semantics and fault tests before choosing a persistence-library replacement or expanding the journal.
- [x] #21 Decide whether CLI command consolidation provides enough consumer benefit to justify public API/dependency migration. Record a keep decision if it does not; a smaller package count is not itself an acceptance criterion.
<!-- AC:END -->
