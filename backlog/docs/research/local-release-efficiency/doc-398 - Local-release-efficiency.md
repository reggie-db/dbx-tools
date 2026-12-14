---
id: doc-398
title: Local release efficiency
type: other
created_date: '2026-12-14T21:00:44Z'
updated_date: '2026-12-14T21:00:50Z'
---
# Local release efficiency

Status: settled for backlog scoping. Verified: December 14, 2026 at `v0.11.69` / `826dfc6c5fd52899865bc0a43d57a8562003916b`.

## Question and answer
Should local release use more parallelism, and was the old design better?

The current flow already overlaps ecosystems and npm uploads, but packing remains blocking and local publication deliberately cold-builds selected package outputs. Previous compiler fan-out may trade lower elapsed time for more startup/memory cost; no comparative benchmark establishes a winner. Older verified-artifact reuse is a useful concept, not a reason to restore the old pipeline wholesale.

## Evidence and analysis
- [Research plan and authorization](doc-388%20-%20Local-release-efficiency-plan.md)
- [Hypotheses and evidence gaps](doc-392%20-%20Local-release-efficiency-hypotheses.md)
- [Current source snapshot](sources/doc-389%20-%20Local-release-efficiency-current-source-snapshot.md)
- [Historical source transitions](sources/doc-390%20-%20Local-release-efficiency-historical-source-transitions.md)
- [Saved runtime observation](sources/doc-391%20-%20Local-release-efficiency-saved-publication-output.md)
- [Evidence matrix](doc-393%20-%20Local-release-efficiency-evidence-matrix.md)
- [Counter-evidence](doc-394%20-%20Local-release-efficiency-counter-evidence.md)
- [Synthesis and follow-up questions](doc-395%20-%20Local-release-efficiency-synthesis.md)
- [Refresh targets](doc-396%20-%20Local-release-efficiency-refresh-targets.md)
- [Research log](doc-397%20-%20Local-release-efficiency-log.md)

## Informs
TASK-109: Improve local release efficiency with measured builds and safe artifact reuse. Deferred, not implemented. TASK-102 and TASK-103 are related completed improvements.
