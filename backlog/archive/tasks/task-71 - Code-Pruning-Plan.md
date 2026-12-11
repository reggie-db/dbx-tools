---
id: TASK-71
title: Code Pruning Plan
status: Backlog
assignee: []
created_date: '2026-12-11T22:46:57Z'
updated_date: '2026-12-11T22:55:52Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/documents/enhancements/doc-53 -
    Code-Pruning-Plan.md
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
- [ ] #1 F008: add the Sequence.join regression test and fix or remove the method.
- [ ] #2 F012: extract the duplicated Mastra route-context resolver.
- [ ] #3 F014: centralize PostgreSQL identifier quoting.
- [ ] #4 F017: centralize the docs package inventory.
- [ ] #5 F023: replace documentation metadata regexes with the existing TOML parser.
- [ ] #6 F027: derive the Graphiti source tag from the installed package version.
- [ ] #7 F029: centralize duplicated Rust documentation error mapping.
- [ ] #8 F033: reuse canonical Lakebase resource-path parsing.
- [ ] #9 F039: key the discovery cache by the parsed address value.
<!-- AC:END -->
