---
id: TASK-58
title: Shared-core utility adoption and duplicate removal
status: Done
assignee: []
created_date: '2026-12-11T22:46:52Z'
updated_date: '2026-12-11T22:55:46Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/documents/enhancements/doc-40 -
    Shared-core-utility-adoption-and-duplicate-removal.md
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
- [x] #1 Remove `object.generator` and its generated exports.
- [x] #2 Remove `net.pathMatch` and its generated exports.
- [x] #3 Remove `options.serializeOpts` unless a production caller is identified.
- [x] #4 Run Projen twice and confirm the second synthesis is unchanged.
- [x] #5 Replace every local generic `isRecord` implementation listed above.
- [x] #6 Replace high-confidence trim-to-nullish expressions.
- [x] #7 Replace the documentation regular-expression escaper.
- [x] #8 Replace production delay-only promises with `asyncUtils.sleep`.
- [x] #9 Add any required direct dependency through `.projenrc.ts`.
- [x] #10 Replace generic configuration-list splitters with `parseList` where the delimiter semantics match.
- [x] #11 Convert the initial eager deduplication targets to `object.sequence`.
- [x] #12 Keep final materialization at sorting, serialization, React, and external API boundaries.
- [x] #13 Review the remaining `map`/`filter`/`Set` chains and record explicit non-candidates rather than converting them mechanically.
- [x] #14 Add a focused `shared-core:usage` report that records runtime-export use by production, test, internal, and generated-binding callers.
- [x] #15 Fail a focused architecture test when a runtime export has no caller and is not an explicit generated-binding entrypoint.
- [x] #16 Reject new generic local implementations of owned utilities such as `isRecord`, `sleep`, `escapeRegExp`, and trim-to-nullish helpers outside an explicit specialized allowlist.
- [x] #17 Keep usage and timing reports informational; do not add wall-clock gates.
<!-- AC:END -->
