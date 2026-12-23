---
id: doc-66
title: Chat event stream differs from the reference
type: other
created_date: '2026-12-11T22:43:51Z'
updated_date: '2026-12-23T18:08:47Z'
---
> Imported supporting material for [TASK-3](../../../../archive/tasks/task-3%20-%20Compact-chat-event-stream.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

---
status: fixed-unverified
created: 2026-12-09
severity: medium
specs:
  - backlog/archive/docs/work/changes/compact-chat-event-stream/specs/chat-event-stream/doc-238 - compact-chat-event-stream-specs-chat-event-stream-spec.md
decisions: []
---

# Chat event stream differs from the reference

The source corrections for D1–D10 are implemented. Focused deterministic checks
and native application live/reload checks pass for the corrected Genie shape,
table, payload and header composition. The broader uninterrupted acceptance
matrix remains open; this report is not release or deployment evidence.

## Correction outcome

- Genie reuses the lamp glyph; ordinary tools use their tool glyph. Full questions
  appear inside the operation details, with raw inspection still trailing,
  initially closed, lazy and quieter.
- Shared Agent Mode contracts preserve output-item lifecycle, query-output
  relationships and native content-part indices. Separate narrative/table parts
  sharing a message item ID no longer overwrite each other. Statement-linked
  output and typed preview artifacts enrich one result; different statements and
  distinct narrative parts remain separate. Older persisted outputs without an
  explicit call link reconcile only an identical statement-linked preview.
- SQL emission does not complete SQL execution. Separate thought IDs close at
  the operation transition; available outputs and terminal evidence settle their
  matching work. Independently completed work stays complete after a later
  failure/cancellation, and an initial zero row count does not imply completion.
- Typed previews use the existing DataGrid and statement presentation owners.
  Raw values remain in the row objects used by CSV; typed numeric sort/display
  values are derived without changing them. Preview rows, columns and displayed
  cell text are bounded independently.
- Meaningful Request/Response payloads use the installed accessible tabs with a
  themed table-header tint, medium-weight selected label and underline, a small
  body gap and one braces control in the tab row. Genie keeps a distinct
  file-icon Details row and starts with
  structured content. Sole conventional payload envelopes collapse recursively;
  raw JSON preserves the full original document. Empty objects retain plain
  placeholders; missing or explicitly undefined output creates no tab.
- Event tables use smaller themed headers, cells and controls with medium-weight
  headers. Tables in final responses keep their full spacing and medium-weight
  headers. Both retain the existing sorting, columns and export controls.
- Raw JSON, SQL, source previews and fenced Markdown code reuse compact copy
  controls that remain at the upper right while their block scrolls. Escaped
  numeric citations keep both brackets with the linked number when wrapping.
- Activity remains the root label, with subordinate current-operation context,
  semantic counts and an available right-aligned total. The shared clock freezes
  terminal totals, ignores earlier segment completion while the turn is active,
  and omits unavailable historical timing instead of summing overlapping calls.
- Native persisted events identify Render Data as a real `render_data` call with
  chart input/output, not the standalone waiting indicator. Its real operation
  remains visible; the duplicated primary header label and spinner treatment
  were corrected without hiding the call.

### Correction verification

- A final focused payload and Markdown run passed **73 tests across 3 isolated
  files**. UI AppKit and UI Mastra source typechecks passed.
- The live application conversation
  `c13bca9f-5cdf-462d-af04-0d3c15f80611` verified a 29px themed tab toolbar,
  a 500-weight selected tab with a 6px body gap, a distinct Details file icon,
  structured/raw switching and a 24px transparent copy action that stayed at
  the upper right after scrolling a 1,446px raw response inside its 256px
  viewport. The same toolbar fit at 390px without horizontal overflow. Event
  table headers were 28px high at 11px medium weight, while final response
  headers stayed 40px high at 12px medium weight.
- The last requested underline refinement is a 1px themed rule at 70% opacity.
  Focused tests cover that final markup. Port 8585 stopped accepting connections
  before a final live underline/copy-hover recheck; the shared demo was not
  restarted. The earlier live density, medium-weight and scroll checks above
  remain the verified browser boundary.
- Numeric citation grouping is verified by the deterministic Markdown test. The
  inspected final answer did not expose a numeric citation, so no live wrapping
  claim is made for that specific conversation.
- **149 tests passed across 11 isolated files**, covering shared Genie
  projection/diffs, live content-part identity, legacy output-only history,
  separate thoughts/queries, zero rows, multiple statements, error/cancel,
  table/raw-value preservation, disclosure, fake-clock timing, approvals and
  raw-event eligibility. UI AppKit, UI Mastra and shared Genie source typechecks,
  plus the affected test typecheck, passed.
- The real application at `http://127.0.0.1:8585` loaded the recorded conversation
  `b2d47f20-6052-41e4-b753-67c9ba6bf759`. Its guest-traffic call now shows one
  formatted interactive grid plus a separate narrative, rather than a duplicated
  table. Persisted progress supplies **zero native Genie thinking events** for
  that call; no thought was invented. The older durable replay API returned 404,
  so that specific turn was checked through its native stored messages instead.
- Two new read-only application turns in conversation
  `c13bca9f-5cdf-462d-af04-0d3c15f80611` completed and reloaded. Their native
  messages preserve content indices and item status; the first has a nested
  Thought, SQL, one grid and separate narrative, while the second legitimately
  has no native thought. No chart, saved artifact or data modification was
  requested by these probes.
- Application checks covered the closed root remaining closed during work,
  semantic expansion before raw JSON, highlighted SQL, formatted grid controls,
  Request/Response switching by pointer and arrow key, completion/reload,
  completed footer controls, and a 390px viewport. Activity stayed bounded at
  352px; mobile row/root controls measured 40px, with internal table scrolling
  and no activity-wide horizontal overflow.
- A live semantic icon used `dbx-activity-shimmer`, a 1.894s period and a stable
  negative phase; reduced motion disabled icon/label animation in the application.
  Live total timing was present. Shared watcher reloads interrupted the
  uninterrupted terminal-clock observation; freeze/overlap/segment behavior is
  verified deterministically, not claimed as an uninterrupted browser result.
- Three older assertions remain unchanged, per the shared-checkout instruction:
  two expect Copy controls during a streaming turn, and one expects an ordinary
  tool spinner instead of the requested semantic tool pulse. The focused changed
  behavior passes; this is not a claim that the entire existing UI suite passes.
- `backlog/docs validate compact-chat-event-stream --strict` passes. The documentation
  link task still stops before link validation at the unrelated 152-word
  AppKit-Slides README paragraph (limit 120). No release, deploy, manual demo
  restart, browser download, or unrelated test repair was performed.

Evidence and logs are retained under ignored
`.tmp/chat-parity-fix-20261209/`. The remaining acceptance item below requires a
stable application checkpoint for the complete parallel/approval/error/cancel
browser matrix and uninterrupted terminal-clock observation. Keep this bug and
the matching OpenSpec follow-up open until that matrix is complete.

## Review boundary

- **A, reference recording:** `Screen Recording 2026-12-09 at 1.42.25 PM.mov`,
  approximately 31.55 seconds. Shows the mockup's Live events sequence.
- **B, application recording:** `Screen Recording 2026-12-09 at 1.47.00 PM.mov`,
  approximately 37.25 seconds. Shows a guest-traffic question, Genie details,
  SQL, tables, and a final chart.
- Both supplied videos are 2596 by 1626 pixels. Timestamps below are approximate
  offsets within each video. Their page layouts differ; no pixel-density or
  row-height comparison is claimed from unnormalized screenshots.
- Analysis used one-frame-per-second extraction for both complete timelines,
  full-size frame inspection, and an additional eight-frame-per-second sample
  of B at 17–20 seconds for motion. No new model request or app interaction was
  needed. The videos' audio was not transcribed.
- Source snapshot: `fe18832a17df8e955bc52da5bc89c1b3697c9a51`.
  The earlier review baseline was `d789b8af4`; the existing follow-up changes
  landed during inspection. The unrelated untracked
  `backlog/archive/docs/work/changes/improve-portable-brand-application/` was left untouched.
  The recording's served commit/build identity is unknown.
- References: [HTML mockup](../../changes/compact-chat-event-stream/event-mockup.html),
  [behavior spec](../../../../archive/docs/work/changes/compact-chat-event-stream/specs/chat-event-stream/doc-238%20-%20compact-chat-event-stream-specs-chat-event-stream-spec.md),
  [design](../../../../archive/docs/work/changes/compact-chat-event-stream/doc-235%20-%20compact-chat-event-stream-design.md),
  [existing tasks](../../../../archive/docs/work/changes/compact-chat-event-stream/doc-239%20-%20compact-chat-event-stream-tasks.md),
  [implementation notes](../../../../archive/docs/work/changes/compact-chat-event-stream/doc-236%20-%20compact-chat-event-stream-implementation-notes.md).
  Later closed-parent disclosure requirements take precedence over the mockup's
  initial automatic opening.

## Investigation differences (before correction)

Priorities: P1 affects result correctness or available data capabilities; P2
affects the requested presentation or lifecycle; P3 is a visual refinement.
“Source-confirmed” does not imply that every path was exercised in B.

| ID  | Priority | Difference and evidence                                                                                                                                                                                                                                                                                                          | Current assessment                                                                                                                                                                                                                                                                                                                                  |
| --- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | P2       | **No dedicated Genie icon.** A at 22s uses the Genie lamp; B at 16–26s uses a database cylinder for both the Genie parent and its query.                                                                                                                                                                                         | Source-confirmed: `toolActivityItem` and `activitySemanticIcon("genie")` select `DatabaseIcon`. An existing `GenieLauncherIcon` already owns the lamp artwork.                                                                                                                                                                                      |
| D2  | P2       | **Running feedback is incomplete and easy to miss.** The user reports no shimmer. B's 17–20s frame sequence does show the Genie icon and text fading, but an ordinary running tool such as Render Data uses a spinner. Nested query/result rows cannot pulse while arriving because the adapter immediately marks them complete. | Partial implementation, not wholly absent animation. The final requested effect was restrained, independently phased opacity pulse rather than a moving gradient. Shared CSS and stable phase offsets already exist; verify coverage and perceptibility in the application.                                                                         |
| D3  | P1       | **Nested Genie formatting is incomplete; raw inspection is too prominent.** A shows the question beneath a concise operation, nested Thinking, Run SQL query, and Result. B at 24–36s does have nested query/results, but no visible Thinking, two Result rows, and a normal-looking Raw request / response event.               | The current source has semantic children and a trailing lazy raw disclosure. Raw is not the only path now, but it must remain secondary and must never substitute for missing semantic content. B alone cannot establish whether native thoughts were supplied. See D4–D5 and the coverage tasks.                                                   |
| D4  | P1       | **The same Genie table can appear twice.** B at 24–36s has two adjacent Result rows. The mockup's embedded native fixture reproduces two Result rows containing identical table content in the current adapter.                                                                                                                  | Source-confirmed reproduction. Keys distinguish attachment IDs, but query output and a later answer-table artifact can represent the same statement under different IDs. The small production test fixture covers repeated same-ID snapshots, not this full shape.                                                                                  |
| D5  | P1       | **Structured Genie tables bypass the richer table owner.** B at 28–36s shows raw column names and ungrouped integers with no visible grid controls. The embedded fixture also contains structured preview rows and column metadata.                                                                                              | `snapshot()` passes every text attachment to `ToolMarkdown`; that renderer deliberately uses a static table. Only the separate `GenieAgentResult.summary` visualization path uses `DataGrid`. Structured attachment metadata is ignored by this projection. Ordinary prose-only Markdown tables can retain their compact rendering.                 |
| D6  | P2       | **No request/response tabs.** The HTML offers Input/Output tabs when both sides are meaningful. Current `ToolCallDetails` stacks request and response vertically. The user now requests subtler tab styling.                                                                                                                     | Source-confirmed mockup mismatch. The spec explicitly excludes tabs for empty payloads but does not clearly require them for two nonempty payloads; the latest user clarification supplies that requirement. B does not open raw payloads, so this is not a video-demonstrated interaction.                                                         |
| D7  | P2       | **The full question becomes both the operation title and root label.** A at 22s has a concise Query inside merchandise sales title and a subordinate question. B at 14–22s repeats a long question in the root and Genie row, with truncation. At 26s, Render Data replaces the Activity label and repeats below.                | Source-confirmed: `askGenieQuestion()` supplies the parent title, and `AssistantActivity` uses the latest running title as the root label. Preserve producer ownership of useful labels rather than introducing a service-name map or prose heuristics in shared Activity.                                                                          |
| D8  | P2       | **A loading indicator appears beneath the activity header.** B at about 26s shows Render Data in the header and again as a spinner row below the Genie subtree.                                                                                                                                                                  | Observed. The visible labeled row is consistent with a generic tool item, so it should not automatically be diagnosed as the standalone response spinner. Current transcript code already suppresses that fallback when activity exists. Trace the actual row/native part and resolve the duplicate presentation without hiding real parallel work. |
| D9  | P2       | **No root elapsed time for a multi-event stream.** A retains total running time at the right of its header. B has a Genie duration but no comparable header duration.                                                                                                                                                            | Source-confirmed mockup/original-request gap: Activity displays root elapsed only for one collapsed item; there is no turn-level elapsed input here. Do not sum overlapping tool times or fabricate historical timing.                                                                                                                              |
| D10 | P3       | **The compact header exposes raw snapshot counts.** B shows combinations such as 2 steps · 17 events; A emphasizes semantic steps.                                                                                                                                                                                               | Source-confirmed: the event count is the tool progress-array length, including repeated snapshots. This is diagnostic volume rather than useful operation count. Keep diagnostics inspectable without giving them primary header weight.                                                                                                            |

## Evidence

A at approximately 22s: dedicated Genie icon, concise title, subordinate
question, nested streaming thought, and header timer.

![Reference nested Genie thinking](evidence/a-22s-mockup-nested-thinking.jpg)

B at approximately 26s: database icons, long title, two Result rows, raw
disclosure, and the repeated Render Data loading presentation.

![Application nested results and loading row](evidence/b-26s-nested-results-and-loading.jpg)

B at approximately 34s: static result table with raw aliases and integer text.
SQL highlighting is present above it and is not missing.

![Application static result table](evidence/b-34s-static-result-table.jpg)

The cropped B samples at approximately 17–19.5s show opacity variation.
Static screenshots cannot establish absence of animation.

![Successive samples of the existing Genie opacity pulse](evidence/b-17-19s-opacity-pulse.jpg)

## Source owners and reproduction

| Concern                                                       | Current owner and relevant code                                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Genie child identity, lifecycle, icons, title, raw disclosure | [tool-pill.tsx](../../../../../packages/js/ui/mastra/src/react/tool-pill.tsx): `genieActivityItems` around lines 106–317; `ToolCallDetails` around 710–756; `activitySemanticIcon` and `toolActivityItem` around 768–898.                                                                                        |
| Existing Genie artwork                                        | [_genie-launcher-icon.tsx](../../../../../packages/js/ui/mastra/src/react/_genie-launcher-icon.tsx): reuse its glyph; do not draw a second lamp.                                                                                                                                                                 |
| Root label, raw event count, top-level timing                 | [assistant-activity.tsx](../../../../../packages/js/ui/mastra/src/react/assistant-activity.tsx): projection and root props.                                                                                                                                                                                      |
| Shared recursion, status icons, disclosures, root timer       | [activity.tsx](../../../../../packages/js/ui/appkit/src/react/activity.tsx): `StatusIcon`, `ActivityRow`, `activityPulseStyle`, and root summary.                                                                                                                                                                |
| Pulse and compact layout                                      | [styles.css](../../../../../packages/js/ui/appkit/src/styles.css): `dbx-activity-shimmer`, reduced-motion queries, and `data-pulsing` selectors.                                                                                                                                                                 |
| Payload header and recursive JSON                             | `ToolCallDetails` above and [record-preview.tsx](../../../../../packages/js/ui/appkit/src/react/record-preview.tsx). Keep the existing nested-string parser, braces control, bounds, and raw/structured state.                                                                                                   |
| Markdown, SQL, grid, value formatting                         | [markdown.tsx](../../../../../packages/js/ui/mastra/src/react/markdown.tsx): `ToolMarkdown`, `TOOL_MARKDOWN_COMPONENTS`, `SqlBlock`; [data-grid.tsx](../../../../../packages/js/ui/mastra/src/react/data-grid.tsx); [statement-presentation.ts](../../../../../packages/js/ui/mastra/src/support/statement-presentation.ts). |
| Native Agent Mode attachment relationships                    | [agent-mode.ts](../../../../../packages/js/shared/genie/src/agent-mode.ts): native item projection, query statement IDs, and preserved text metadata. Inspect this owner before inventing another attachment contract.                                                                                           |
| Transcript waiting and response fallback                      | [chat-transcript.tsx](../../../../../packages/js/ui/mastra/src/react/chat-transcript.tsx): `activeTurnHasActivity`, `showWaitingIndicator`; [bubbles.tsx](../../../../../packages/js/ui/mastra/src/react/bubbles.tsx): `suppressResponseStatus`, `showResponseStatus`.                                                 |
| Timing and thought reuse                                      | [_activity-timing.ts](../../../../../packages/js/ui/mastra/src/react/_activity-timing.ts), [_thought-activity.tsx](../../../../../packages/js/ui/mastra/src/react/_thought-activity.tsx).                                                                                                                              |
| Existing Genie regression fixture                             | [genie-events.ts](../../../../../packages/js/ui/mastra/test/fixtures/genie-events.ts) and [tool-pill.test.ts](../../../../../packages/js/ui/mastra/test/tool-pill.test.ts).                                                                                                                                            |

The focused reproduction extracted `genie-run-fixture` from the HTML, passed
its `genie` ToolEvent to the current `genieActivityItems`, and inspected/rendered
the returned child details through Bun and React's existing static renderer.
It produced **Thought, query, Result, Result**. The last two rendered the same
table. This establishes a current source defect independently of B's runtime
version; it does not establish B's native attachment IDs.

Prefix replay of the same fixture also produced a running Thinking row beside
an already-complete query immediately on the query event, and complete Result
rows on text events before terminal status. Its thought and SQL have different
attachment IDs, so the current same-attachment query check does not end that
thought at the phase transition. Existing tests put them on the same attachment
and do not cover this distinction.

Temporary frame extraction, initial dirty baseline, and reproduction output are
under ignored `.tmp/event-stream-review-20261209/`. The committed evidence
contains only cropped images; neither full video nor the supplied native export
was copied into the bug folder.

## Tasks

- [x] **D1 — Reuse the Genie glyph.** Use the existing icon owner for semantic
      Genie rows, with appropriate row sizing. Keep query/tool/skill/thought icons
      distinct, without adding a redundant Genie label. Give ordinary tools their
      tool icon; reserve the generic spinner for unrecognized event kinds.
- [x] **D3–D4 — Reconcile semantic Genie artifacts.** Add a sanitized fixture
      preserving the supplied run's separate thought/query IDs, query-output
      attachment, later answer/table metadata, and cumulative snapshots. Reconcile
      equivalent results using native statement/artifact relationships, not global
      text deduplication. Preserve distinct messages, multiple queries, narrative
      answers, and legitimately repeated values. Verify one visible result per
      actual result in live, final, and output-only history.
- [x] **D3 — Keep raw inspection secondary.** Verify nested thought/query/result
      rows lead for every supported native shape. Keep raw request/response lazy,
      initially closed, and visually quieter than substantive operations; opening
      Genie must not substitute raw JSON for semantic children. The latest existing
      spec requires trailing raw inspection, so do not simply remove its access.
- [x] **D5 — Restore structured-result capabilities.** Route available typed
      preview rows/columns through existing statement and DataGrid owners, retaining
      raw values for sorting/export, formatted values, column controls, and bounds.
      Keep prose and unstructured Markdown on the existing Markdown path. Do not
      add a parser, fetch, result cache, or mockup table implementation.
- [x] **D2–D3 — Correct nested lifecycle projection.** Use native operation/message
      evidence to distinguish generation, SQL execution, streaming results, and
      termination. Do not infer completion merely from the presence of SQL/text or
      infer every query/result is running until the whole tool ends. Cover separate
      thought/query attachment IDs, error, cancellation, and multiple queries.
      Configure the shared thought/row owners rather than copying their logic.
- [x] **D2 — Verify pulse coverage and visibility.** Check computed animation
      names, opacity range, semantic icons, active statuses, stylesheet loading, and
      reduced-motion in the actual application. Compare parallel and nested active
      rows to the HTML. Retain stable per-ID phase/duration variation and the
      restrained opacity effect; terminal/pending rows must remain static.
- [x] **D6 — Add subtle payload tabs through the existing tab owner.** Show one
      active Request/Response panel when both payloads are meaningful. Prefer muted
      text with a small active indicator over a heavy tab background. Preserve
      keyboard/focus behavior and the header braces toggle. For `{}` retain plain
      Request / Empty response; do not create tabs for missing output or only one
      meaningful side. Keep null, strings, arrays, errors, and truncation distinct.
- [x] **D7–D8 — Reconcile header and loading composition.** Retain Activity as
      the root label and a concise, subordinate current-operation summary. Place
      the full Genie question in its details. Identify the Render Data row in native
      replay before changing fallback logic; avoid repeating its title as the header
      label or leaving a spinner-looking row without clear semantic ownership.
      Preserve real parallel rows, error visibility, and an initial waiting state.
- [x] **D9–D10 — Finish compact header metadata.** Reuse reliable turn timing
      and the shared ticking/formatting owner for a right-aligned live total where
      available. Freeze at termination and omit unavailable historical timing.
      Prefer meaningful step counts; move raw snapshot volume to diagnostics.
- [x] **Acceptance — Validate real shapes in the application.** Cover an already
      open and a closed root, nested live Genie thoughts/SQL/results, final replay,
      parallel tools, subtle tabs, recursive JSON strings, empty payloads,
      approvals, footer, keyboard access, 390px layout, and reduced motion. Use
      deterministic event replay/fake clocks for correctness and one stable browser
      batch for visual acceptance. Do not treat a standalone fixture harness as
      proof that the real application projects every native payload correctly.
- [x] **Ownership — Repeat the focused DRY review after corrections.** Keep one
      recursive Activity tree, one thought implementation, one lifecycle/timing
      policy, one pulse owner, one payload section/tab builder, and the existing
      SQL/Markdown/JSON/grid renderers. Semantic differences should be configuration
      or native projection, not parallel DOM/component construction.

## Already present, intentional, or not established

- Follow-up tasks **9.1–9.4 are now checked** in the existing change. Current
  source already leads with semantic Genie children, supports wrapped
  output-only history, keeps closed parents closed during streaming, and
  reconciles correlated model selection. Do not re-file these as wholly absent
  functionality. New fixes still need application-level acceptance.
- Root expand/collapse-all, recursive shared rows, a shared thinking/reasoning
  constructor, SQL highlighting/copy, bounded details, and independently phased
  pulse CSS are present. The absence of a moving gradient is consistent with
  the later opacity-pulse request.
- B does not establish missing native Genie thoughts: obtain its durable replay
  and compare supplied thoughts to projected rows before diagnosing loss.
  Likewise, “Reasoned” with no duration is valid for under-one-second or
  unavailable timing. Do not fabricate text or durations to match the fixture.
- Model choice and setup/skill/tool counts depend on real native events.
  Differences between the fixture's GPT model/setup sequence and B's selected
  Glm model are not themselves defects.
- B does not exercise payload tab interaction, nested JSON, built-in count
  adapters, approval readiness, mobile behavior, or the new answer's completed
  action row. Those require validation, not claims that they are absent.
- B contains two identical user bubbles. Their native IDs/retry history are
  unavailable here; verify those before filing duplicate submission. Never
  deduplicate legitimate user messages by text.
- The bounded activity scrollbar is intentional. Its presence alone is not a
  defect; preserve bounded/lazy rendering while improving content.

## Investigation validation (before correction)

Both video timelines and the motion sample were inspected. The current native
fixture projection reproduced duplicate results and the lifecycle gap described
above. No production code, OpenSpec artifacts, demo processes, or dependencies
were changed for this investigation. No app restart, release, or deployment
was performed.

Documentation checks:

- Changed Markdown passes Prettier and `git diff --check`; report-relative
  source and evidence links resolve.
- The project-docs lifecycle lint reports existing missing metadata in older
  documents, with no finding for this report.
- `bun run docs:link-check` is blocked before link validation by the existing
  152-word paragraph in `packages/js/node/appkit-slides/README.md` exceeding its
  120-word limit. That unrelated file was not changed.
