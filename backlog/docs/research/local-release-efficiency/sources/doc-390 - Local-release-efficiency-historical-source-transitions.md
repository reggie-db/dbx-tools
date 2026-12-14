---
id: doc-390
title: Local release efficiency - historical source transitions
type: other
created_date: '2026-12-14T21:00:27Z'
updated_date: '2026-12-14T21:00:46Z'
---
# Historical source transitions

- Source ID: src-history.
- Publisher: dbx-tools repository maintainers.
- Type: primary immutable Git history dataset.
- Repository: this checkout; inspect the commit/path pairs below with `git show`.
- Historical dates: 2026-10-04 through 2026-12-14. Accessed: 2026-12-14.
- Independence group: dbx-tools repository, same origin as src-checkout.
- Credibility 5/5: exact patches and historical source. Recency 5/5 for historical claims: commit contents are immutable. Relevance 5/5: the actual predecessor implementations.

| Transition | Verified behavior | Tradeoff |
| --- | --- | --- |
| Parent of `23ee853a7`, before October 4, 2026 direct-tag rewrite | `projen/tasks/local-publish.ts` accepted a candidate directory, Git SHA, tag and version, verified the manifest, and uploaded prebuilt npm/Python archives concurrently. `release-candidate.ts` built npm first and Python afterward, then wrote the candidate manifest. | Useful build-once/upload-many identity concept; artifact reuse did not mean the whole pipeline was parallel. Candidate and manifest orchestration added complexity. |
| `23ee853a7`, October 4 | Replaced candidate-directory local publication with direct workspace build-and-publish subprocesses; removed `release-candidate.ts` and `release-manifest.ts` (653 lines removed across those two files). `286a868f7` later that day connected local publication after tagging. | Simpler direct-tag flow, but local retries rebuild. Do not infer that the old end-to-end release was faster or restore the removed machinery wholesale. |
| `d0640ea27`, October 29 | Replaced mixed per-package pack/upload work with a full packing phase followed by `publishNpmArchives()`. | The old mixed flow could overlap network publication with later packing, but could also upload before another npm package's pack failed and lacked the present full-pack barrier. |
| `3592ad8ab`, November 2 | Added deletion of existing compiled output before publication builds. | Prevents deleted/renamed files surviving in release archives; earlier warm-looking behavior could retain stale files. |
| `0ed04cf4b`, December 3 | Added removal of the corresponding TypeScript incremental state and relative-import archive verification. | Required complete re-emission after clearing outputs; removing this guard alone is unsafe. |
| Parent of `96fed916a`, until December 14 at 11:25:46 EST | `publish.ts` ran one filtered Bun command across all compiled publishable packages, producing many package-level Projen/TypeScript invocations in parallel. | More compiler concurrency and narrower roots, but more processes/startup and memory contention. No equivalent benchmark was located. |
| `a8706796d`, December 14 at 10:50:08 EST; TASK-102 | Removed duplicate validation preflight and preserved validation caches. | Already-delivered improvement; not a reason to remove the remaining release validation. |
| `96fed916a`, December 14 at 11:25:46 EST; TASK-103 | Replaced the filtered compiler fan-out with `bun run compile`; AppKit vendoring also compiles once through the root before native hooks. | Fewer compiler processes but broader compilation roots and reduced compiler parallelism. Structural improvement is not a measured wall-time result. |

## Reproduction
Use `git show 96fed916a^:projen/tasks/publish.ts`, `git show 96fed916a -- projen/tasks/publish.ts`, `git show 23ee853a7^:projen/tasks/local-publish.ts`, `git show 23ee853a7^:projen/tasks/release-candidate.ts`, and the transition commits above. No checkout or reset is needed.

## Claim effects and limitations
Refutes a blanket claim that the current release lacks parallelism. Supports evaluating the old artifact-reuse concept without restoring its draft-promotion system. Leaves both previous-versus-current total duration and peak memory unknown. Task summaries record historical validation but were not rerun here.
