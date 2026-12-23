---
id: doc-236
title: compact-chat-event-stream - implementation-notes
type: other
created_date: '2026-12-11T22:45:55Z'
updated_date: '2026-12-23T18:08:42Z'
---
> Imported supporting material for [TASK-3](../../../../../archive/tasks/task-3%20-%20Compact-chat-event-stream.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Implementation audit

## User-review corrections

The initial browser review missed a default-view defect: expanding Genie mounted
the raw response before its semantic child stream, filling the bounded viewport.
The screenshot supplied during review demonstrated that the prior raw-inspection
check did not establish mockup parity.

The final payload review also found excess chrome and weak distinction between
the Details row and its JSON action. Details now uses a file icon, while the
braces icon remains the structured/raw control. Request/Response tabs share that
control in one tinted table-header-style row, use a medium-weight selected label
and underline, and retain only a 6px gap before the compact body. Event tables
opt into smaller themed header, cell and toolbar spacing while final response
tables remain full-sized; headers use medium weight in both contexts. Structured
views recursively remove sole
conventional payload envelopes; raw JSON preserves the exact source document.
Raw JSON and other source blocks reuse the compact sticky copy control, and
numeric Markdown citations keep both brackets with the link.

- `toolActivityItem` now supplies semantic children first and a trailing, initially
  closed **Raw request / response** row. It uses the existing shared Activity
  disclosure and `ToolCallDetails`/`RecordPreview` owners; no second tree or
  disclosure state was added. Opening Genie no longer mounts its raw preview.
  Raw inspection includes native request fields, and wrapped output-only history
  is recognized through the same native message schema used by the projection.
- The follow-up parent rule supersedes the original automatic-root-opening
  decision. Shared Activity and the Genie adapter no longer open ancestors when
  thinking starts. Active thought rows expand only within already-open parents;
  completion collapses the automatic thought while preserving the parent's
  manual state.
- New model selection emits only native route metadata. The UI reconciles the
  older status against its correlated route identity, retaining unrelated setup
  statuses and updating the actual selected model in one row.
- The reported `external_get_space_description` failure came from using a native
  Code Mode sandbox function name as a direct tool name. Installed Mastra 1.86.0
  generates those declarations in `createCodeMode`; its native tool-search
  processor exposes `search_tools`/`load_tool` until catalog tools are loaded.
  Routing instructions now explicitly scope `external_*` to TypeScript code and
  require successful loading of the exact catalog name for direct calls. No
  namespace-repair alias, execution wrapper, or native error suppression was added.

Correction verification on December 9, 2026:

- The final focused payload/Markdown suite passed 73 tests across three files.
  UI AppKit and UI Mastra source typechecks passed. The live application verified
  the 29px themed toolbar, 500-weight selected tab, 6px body gap, distinct Details file
  icon, structured/raw switching, a 24px sticky copy action through vertical
  scrolling, and the same toolbar without overflow at 390px. Event table headers
  measured 28px/11px/medium, while final response headers stayed
  40px/12px/medium. Citation grouping
  is covered deterministically because the inspected conversation did not expose
  a numeric citation in the final answer surface.
- The final requested underline refinement uses a 1px, theme-foreground rule at
  70% opacity in light and dark themes. Its focused markup test passes. The
  shared demo then stopped listening on port 8585, preventing the last live
  underline/copy-hover recheck; it was not restarted by this task.
- Focused isolated suite: 150 passed, 2 existing streaming-Copy expectation
  failures across 152 tests/9 files. The prior released-baseline failures remain
  unchanged. Mounted tests cover Genie live/output-only/failed/cancelled views,
  raw lazy mounting and unmounting, root expand/collapse, closed ancestors,
  completion, and persisted model correlation in either event order.
- UI AppKit/UI Mastra source and test typechecks and node AppKit-Mastra source
  typecheck passed. Native tool-search/workspace and durable replay tests passed,
  including preserved generated Code Mode functions and route-only selection.
- One final Playwriter batch used current production components/CSS, compiled
  through installed Vite/Tailwind in an ignored file harness. Desktop and 390px
  checks verified semantic Genie rows before optional raw inspection, native SQL
  and Markdown, raw unmounting, active nested thoughts, closed-parent behavior
  across chunks, parent preservation at completion, and one selected-model row.
  The activity viewport remained bounded at 352px; mobile root controls measured
  40px; no page-wide horizontal overflow or browser errors were observed.
- The standalone mockup's Genie scene opened without errors and confirmed the
  semantic-child-first composition. Harness screenshots and interaction logs are
  retained under ignored `.tmp/genie-correction-validation/`. No app server was
  started/restarted, no download was triggered, and no release/deploy was run.

This correction supersedes conflicting automatic-root and raw-first claims in
the original audit below. It does not claim a new live-model inference or remote
deployment verification.

## Snapshot boundary

The initial isolated worktree at `feature/chat-event-rendering` was seeded from root `e6c1f04a0` with 84 dirty/untracked paths, while another agent owned the root checkout. The root subsequently released those same paths as `v0.11.52` (`670568bcc`). Before implementation, the isolated seed was backed up in ignored root `.tmp/chat-event-rendering-seed.patch` and `.tmp/chat-event-rendering-seed-untracked.tar.gz`, and the worktree was reset to the released tag. The differences were generated/package-version outputs and the standalone mockup formatter rebuild required by the pre-commit scanner; no isolated implementation edits had been made. The root checkout remains separate. Another chat-event agent was cancelled after creating the seed worktree; it did not implement production code.

## Ownership map

| Concern                           | Existing owner                                                                                        | Intent / duplicate removal                                                                                                    |
| --------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Recursive activity and disclosure | `packages/js/ui/appkit/src/react/activity.tsx`                                                        | Extend row and root policy, keep 40-item paging and lazy details; remove `separate`, `directSingle`.                          |
| Styles and running indicators     | `packages/js/ui/appkit/src/styles.css`                                                                | Reuse existing status selectors, add stable id-based pulse and reduced-motion rules.                                          |
| Ordered native projection         | `packages/js/ui/mastra/src/react/_assistant-activity.ts`                                              | Retain native part identity and Markdown; keep ordinary pre-tool prose as progress.                                           |
| One thought constructor           | `packages/js/ui/mastra/src/react/_thought-activity.tsx`                                               | Feed both native reasoning and explicit thinking through shared Activity rows; delete `InlineReasoning`.                      |
| Genie snapshot reconciliation     | `packages/js/ui/mastra/src/react/tool-pill.tsx` and `support/tool-events.ts`                          | Group by message/attachment identity, project shared child rows; remove top-level duplicate thought and bespoke nested cards. |
| Payload chrome and recursive JSON | `packages/js/ui/mastra/src/react/tool-pill.tsx`; `packages/js/ui/appkit/src/react/record-preview.tsx` | Keep bounded preview; expose RecordPreview control in section header, not a second raw-view state.                            |
| SQL, Markdown, tables             | `packages/js/ui/mastra/src/react/markdown.tsx`, `data-grid.tsx`, `support/statement-presentation.ts`  | Keep these renderers, never import mockup bundle.                                                                             |
| Known built-in semantics          | `packages/js/node/appkit-mastra/src/agents.ts` processors and `packages/js/shared/mastra/src/wire.ts` | Add typed producer metadata only if native event fields are absent; no tool-name policy in generic UI rows.                   |
| Model metadata and timers         | `packages/js/ui/mastra/src/react/selected-model-pill.tsx`, shared Activity                            | Reuse selected-model projection, share a single bounded clock; do not derive historical times.                                |
| Approval and footer               | `packages/js/ui/mastra/src/react/bubbles.tsx`                                                         | Keep decisions and action eligibility, change only preceding spacing.                                                         |

Verification evidence and any retained distinctions will be updated with the implementation. The scanner is supplementary, not a substitute for this source-level review.

## Implemented ownership review

| Concern                       | Implemented owner and removed path                                                                                                                                                                                                                                             | Evidence                                                                                                                                                                           |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Recursive tree and disclosure | `activity.tsx` owns root/row choices, nesting, 40-row pages, issue review, anchoring and lazy mounts. Removed split lanes and singleton row bypasses. Root choices reset row overrides and apply to subsequently paged rows; manual row choices survive chunks/completion.     | `activity.test.ts`, `activity-disclosure.test.ts`; live keyboard and nested-scroll checks.                                                                                         |
| Thought construction          | Private `_thought-activity.tsx` constructs both native reasoning and typed thinking, including Genie thoughts. Both use `ToolMarkdown`. Removed `InlineReasoning`, `compactReasoningText`, `toolReasoningSections`, and the second top-level Genie thought append.             | Mixed-order, Markdown-preservation, continuation, answer-start and disclosure tests.                                                                                               |
| Timing                        | Private `_activity-timing.ts` owns bounded per-turn timing metadata and one subscription shared by mounted timed fields. Native Genie `started` and actual tool running evidence can start live clocks; queued/before metadata cannot. History/remounts never infer a start.   | Controlled-clock projection and mounted-component tests cover parallel starts, queued/approval evidence, parent termination, freeze, unsubscribe and native Genie start.           |
| Duration formatting           | `selected-model-pill.tsx` retains the existing duration formatter with an optional precision parameter. Thought construction reuses it and omits redundant right-side completed durations.                                                                                     | Under-one-second, exactly-one-second, multi-second, missing/invalid time tests.                                                                                                    |
| Motion                        | Shared Activity CSS owns pulse/spinner/reduced-motion behavior. `activityPulseStyle` derives stable phase/duration from the existing `shared-core` `fnvHash`, rather than keeping a local hash algorithm.                                                                      | Deterministic tests, including adjacent tool IDs; browser phases `-779ms`/`-1854ms` with durations `1847ms`/`1833ms`; reduced-motion animation `none`.                             |
| Native projection             | `_assistant-activity.ts` preserves native ordering and identities. Ordinary prose stays progress. Actual resolved model metadata updates one row using existing model-name/route helpers.                                                                                      | Activity, selected-model and tool-events tests.                                                                                                                                    |
| Built-in semantics            | Node `_tool-presentation.ts` supplies generic before/after metadata through supported native processor hooks. No tool execution wrapper, result transformation or UI tool-name count policy.                                                                                   | Real ToolSearchProcessor, SkillSearchProcessor, createSkillTools, published buildAgents registration, failed load, durable suspension/resume and persisted replay tests.           |
| Wire contracts                | `shared-mastra/src/wire.ts` owns the optional documented Zod metadata. Native hook argument types are imported. Private native result schemas are not exported by installed Mastra 1.86; one minimal evidence schema reads only semantic fields and preserves native payloads. | Boundary tests verify stripping/default behavior and malformed optional metadata fallback; source/test typechecks.                                                                 |
| Persistence                   | Native `writer.custom` and native message storage remain authoritative. Before/after snapshots are each persisted once under a correlated part ID; native append-only payload snapshots are intentionally retained and the UI projects the latest applicable value.            | Native durable registration/lifecycle tests, including approval suspension via native generate/resume. No browser collector or parallel message store.                             |
| Genie identity                | Pure `genieActivityItems` in `tool-pill.tsx` keys by call/message/attachment/artifact, enriching cumulative snapshots. Removed bespoke Genie sub-disclosures and presentation-only generic log duplication.                                                                    | Sanitized 19-record snapshot fixture, rewritten SQL, output-only history, anonymous slots, reused attachment IDs, terminal/error tests; browser has one thought, query and result. |
| Payload chrome                | `ToolCallDetails` has one section construction path. `RecordPreview` owns raw/structured state; optional `header` positions its braces control and `defaultRaw` supports already-presented Genie output. Real `{}` alone becomes Request/Empty response.                       | Record-preview/tool-pill/disclosure tests and live raw switching. Missing/null/arrays/strings remain distinct.                                                                     |
| Content renderers             | Existing `SqlBlock`, `ToolMarkdown`, `RecordPreview`, `DataGrid` and statement presentation retain formatting, safe links, bounds, sorting, columns and export. No mockup renderer, parser, highlighter, table or result cache was copied.                                     | Existing formatter suites; browser SQL, nested JSON, numeric formatting and columns. CSV/export availability inspected without triggering downloads.                               |
| Approvals and actions         | Existing `bubbles.tsx` decision/readiness/footer owners are unchanged except for the preceding approval gap.                                                                                                                                                                   | Approval/readiness, diagnostic/export/activity-only tests; mobile ready/loading cards and completed export menu.                                                                   |

Repository search finds the removed `separate` value only in the explicit legacy-preference fallback test. There is one recursive activity tree and one thought constructor in the touched flow. Domain extraction (Genie native snapshots and built-in result semantics) remains distinct from shared presentation. No unresolved duplicate presentation owner was found in this source review.

## Verification results

- Focused cross-package suite: 215 passed, 2 failed across 217 tests/26 files. The two failures are the released compact/expanded expectations for Copy during streaming. A separate released-root baseline reproduced those expectations failing; footer policy already hides final controls during active turns. They were preserved, not repaired as part of this change.
- Final shared Activity/pulse suites: 25 passed. Final timing suites: 5 passed, including mounted native Genie execution evidence. Native producer/registration/lifecycle suites passed, including durable approval suspension/resume and model-result preservation.
- Source builds passed for UI Mastra, node AppKit Mastra and demo. UI AppKit/UI Mastra test typechecks and a focused node presentation-test typecheck passed. The wider node test project retains unrelated sibling-fixture rootDir and ES2022 `findLast` failures; no such errors occur in the new presentation test.
- Changed-file ESLint, Prettier and `git diff --check` passed. Projen synthesis regenerated exports, test inventory and the existing happy-dom dev-dependency declarations without a lockfile change.
- `bun run slop:review` passed its configured hard gate: 1,226 analyzed files, no failed/warned/quarantined files, 142 with nonblocking findings. This scan supplements the owner-by-owner source review above; it does not certify repository-wide DRY conformance.
- Final batched browser review used the actual production components and CSS in an ignored, self-contained file harness, built with the installed Vite/Tailwind owners. No demo was started or manually restarted. Desktop and 390px checks covered manual/automatic/root disclosure, native/typed thoughts, answer-start collapse, independent live clocks and pulse, terminal/reload states, reduced motion, nested Genie, empty/nonempty JSON, SQL/table owners, approvals and completed export choices. Native scroll surfaces remained bounded (352px), mobile controls measured 40px, and no page-wide horizontal overflow or final page console errors were observed. A 1,000-parent history realized only its current 40-parent page (plus 40 explicitly expanded children). Screenshots/logs are retained with the ignored validation evidence.
- The first standalone harness attempt exposed an ECharts initialization problem in Bun's IIFE bundle. Rebuilding through the installed Vite production bundler resolved the harness startup; no production dependency or framework code was patched.
- `backlog/docs/work/changes/compact-chat-event-stream/event-mockup.html` opened directly via `file://`, with no external script/style/image assets and no browser errors. Production code does not import it.
- `backlog/docs validate compact-chat-event-stream --strict` passed.
- `bun run docs:link-check` remains blocked by the unchanged 152-word paragraph in `packages/js/node/appkit-slides/README.md` (120-word maximum). It fails during README synchronization before link checking. The underlying checker cannot run without generated site content. This is the same unrelated docs gate seen in the completed v0.11.52 release, not a passing link check.

## Delivery boundary and cleanup

The already-authorized release completed separately as `v0.11.52` before this implementation. This change has not been released or deployed. Per the follow-up request, the implementation is being committed and fast-forwarded into root `main`, preserving the unrelated `improve-portable-brand-application` planning work. No additional release bump is authorized.

The ignored original scratch study was preserved at root `.tmp/chat-event-rendering-study-20261209`, removing the obsolete `scratch/chat-event-rendering` location without deleting its brief, research, verification script or screenshots. Initial seed backups remain preserved. The active worktree is removed only after its commit is reachable from `main` and ignored validation evidence has been moved out.
