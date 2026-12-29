---
id: TASK-85
title: Core-first duplication cleanup
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-11T22:47:02Z'
updated_date: '2026-12-29T00:58:29Z'
labels: []
dependencies: []
documentation:
  - backlog/docs/work/enhancements/doc-70 - Core-first-duplication-cleanup.md
type: enhancement
ordinal: 13000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was active.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Audit remaining Priority 2 and 3 candidates against shared-core/core and installed package APIs; consolidate only behaviorally identical owners, otherwise record lifecycle or error-contract dispositions. Run focused validation for any edits and leave task In Progress.

Recheck containment, profile input, Lakebase search config and fuzzy ranking against the current owners. Consolidate exact duplicates and test contracts.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Progress note: Priority 1 host containment checks unified under file.relativePathWithin in @dbx-tools/core. Additional core-first duplication cleanup across foundational packages and configs remains tracked in doc-70. Task remains In Progress.

Priority 2/3 audit completed. No additional consolidation met the single-owner threshold: JSON readers preserve throw/cause contracts; auth CLI token parsing preserves AuthError diagnostics and token normalization; fs os-path cache has keyed/bypass/invalidation semantics unlike core cachedRecord/shared memoize; cache package owns Cacheable/Keyv tiered persistence lifecycle; Projen task wrappers add task-specific subprocess defaults while delegating execution to core; Python binding/generation and bundle/config discovery retain distinct lifecycles. Focused checks: bun test packages/js/node/core/test/file.test.ts (11 pass, 1 skip); bun test projen/test/python-node-bindings.test.ts projen/test/task-command.test.ts (5 pass); bun test packages/js/node/auth/test/runtime-auth.test.ts packages/js/node/cache/test/cache.test.ts (12 pass, expected cache warning logs). An attempted root test:unit invocation with a file argument was invalid CLI usage and made no code changes.

December 23, 2026 backlog review: The original containment work and audit dispositions are on main (b5ae728ae; core file suite: 11 passed, 1 skipped). Review the later containment check in opencode-ai-decide/src/references.ts against core relativePathWithin. For doc-72, TASK-90.1 criterion 4 already owns listenClientUrl. Recheck the search Lakebase CONFIG_SCHEMA, profile-list parsing and ranking candidates against current owners; document distinct contracts before closing.

Recovered from branch task-85-core-first-duplication (recorded December 14, 2026, before the December 23 review): Progress note: relativePathWithin verified and working across core, file, and path utilities with passing unit tests. Foundational adjacent package audits (json, object, async-utils) pass without issues.

6dde1322b and 3e5a32202: reused core.relativePathWithin in OpenCode references with realpath and no-follow behavior retained; unified DatabricksProfileListSchema, schema-derived Lakebase full-text options and manifest (indexes required), and the ranking threshold. Query type now reflects the sole implemented full_text value. CLI listener ownership verified in TASK-90.1. Validation: synthesis and compile passed; search Vitest 10 passed, affected Bun rerun 88 passed across seven files, including model and search. Earlier audit notes document distinct contracts.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Finished the core-first audit and consolidated the remaining shared contracts. Distinct error and lifecycle behavior stays with its existing owners.
<!-- SECTION:FINAL_SUMMARY:END -->
