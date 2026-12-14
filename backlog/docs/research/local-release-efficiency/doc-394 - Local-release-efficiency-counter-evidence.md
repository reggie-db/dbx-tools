---
id: doc-394
title: Local release efficiency - counter-evidence
type: other
created_date: '2026-12-14T21:00:36Z'
updated_date: '2026-12-14T21:00:48Z'
---
# Counter-evidence and alternative explanations

1. Searched `publishLocalRelease()` before assuming output order meant sequential execution. Both subprocesses already start together. This changed the initial conversational recommendation.
2. Compared default root validation with publication compilation. TASK-102 already removed duplicate broad validation, and root `test` does not compile. The remaining cold compile cannot simply be called duplicated validation.
3. Compared `mapConcurrent()` call sites with subprocess ownership. Uploads really overlap; packing calls synchronous APIs. Raising a shared concurrency number alone does not make packing parallel.
4. Searched historical output cleanup changes before recommending preserved incremental state. November output cleanup and December build-info cleanup protect against stale/deleted artifacts and incomplete re-emission.
5. Inspected the old candidate builder as well as its upload function. Artifact reuse existed, but npm and Python builds were sequential. The old system is not evidence that the whole release was faster.
6. Inspected actual root compile inputs and the prior filtered command. The current design starts fewer compiler processes but covers 57 roots including demo/tooling. Lower process count alone does not establish lower elapsed time.
7. Inspected the old mixed pack/upload flow. Pipelining could reduce elapsed time, but restoring it would lose the current npm all-pack-success barrier unless that safeguard is retained.
8. Reviewed the saved log and searched relevant Git deltas/task records for comparative evidence. Historical validation results exist, but no apples-to-apples compiler/packing benchmark was established. No timing claim is promoted.

Sources: [current checkout](sources/doc-389%20-%20Local-release-efficiency-current-source-snapshot.md), [Git history](sources/doc-390%20-%20Local-release-efficiency-historical-source-transitions.md), [saved runtime output](sources/doc-391%20-%20Local-release-efficiency-saved-publication-output.md).
