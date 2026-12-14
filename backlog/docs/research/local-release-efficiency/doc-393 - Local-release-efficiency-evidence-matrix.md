---
id: doc-393
title: Local release efficiency - evidence matrix
type: other
created_date: '2026-12-14T21:00:34Z'
updated_date: '2026-12-14T21:00:47Z'
---
# Evidence matrix

All sources originate in this repository or its local runtime. These are single-project findings, not independently benchmarked results.

| Claim | Supporting evidence | Counter-evidence / limit | Confidence |
| --- | --- | --- | --- |
| Ecosystems already overlap; npm uploads have bounded dependency ordering. | [Source snapshot](sources/doc-389%20-%20Local-release-efficiency-current-source-snapshot.md) 1, 7; [saved runtime observation](sources/doc-391%20-%20Local-release-efficiency-saved-publication-output.md) | Interleaved stdout is not a phase timing trace. | High for code behavior |
| Default local compilation is deliberately cold for published packages. | Source snapshot 2; [November/December history](sources/doc-390%20-%20Local-release-efficiency-historical-source-transitions.md) | Root compile normally supports incremental state; local publisher intentionally clears selected state. | High |
| Packing workers do not produce pack-process overlap. | Source snapshot 5, 6 | Upload workers are genuinely asynchronous and must not be confused with packing. | High from static control flow |
| Compiler fan-out versus one root process is an unresolved performance tradeoff. | Historical source, TASK-103; 57 current roots | No comparable timing or memory baseline. | Unknown for performance |
| Prebuilt verified archive reuse is a historical capability. | Pre-October-4 source | Original candidate builder was sequential and orchestration was later removed. | High for capability, unknown for end-to-end speed |
| Cross-ecosystem validation barrier is missing. | Source snapshot 1, 8, 9 | Each ecosystem has its own build/check safeguards; shutdown cannot undo already accepted uploads. | High |
| Current validation is not a second TypeScript compile. | Source snapshot 4; TASK-102 | Requested demo vendoring may invoke another root compile after local publication. | High for default configuration |
