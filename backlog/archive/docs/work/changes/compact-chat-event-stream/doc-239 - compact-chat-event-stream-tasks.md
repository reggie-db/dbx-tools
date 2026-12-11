---
id: doc-239
title: compact-chat-event-stream - tasks
type: other
created_date: '2026-12-11T22:45:57Z'
updated_date: '2026-12-11T22:59:06Z'
---
# Tasks

These are implementation tasks, not authorization to apply the plan. Follow [design.md](doc-235%20-%20compact-chat-event-stream-design.md) and the [behavior spec](specs/chat-event-stream/doc-238%20-%20compact-chat-event-stream-specs-chat-event-stream-spec.md). Keep the [HTML reference](../../../../../docs/work/changes/compact-chat-event-stream/event-mockup.html) self-contained and use existing production formatters rather than copying its embedded code.

## 1. Align guidance and establish the ownership gate

- [x] 1.1 Before editing production code, update only the conflicting event/reasoning guidance in `AGENTS.md` (now `packages/js/ui/mastra/AGENTS.md`) to the inline ordered stream and automatic live disclosure policy. Verify it preserves native reasoning provenance, producer-owned labels, approval boundaries, lazy/bounded details, and durable-only diagnostics.
- [x] 1.2 Add implementation audit notes within this change, seeded from the inspected owner table in `design.md`, covering row/thought construction, mapping, state, formatters, styles, and known duplicate-removal targets. Verify each concern has one intended owner and record the unrelated dirty baseline without overwriting others' work.
- [x] 1.3 Add small sanitized native fixtures for mixed activity, structured and text-returning Mastra skills/tools, and the supplied Genie run's snapshot pattern to the owning test suites. Verify fixtures use real native field shapes, preserve message/attachment identity, contain no credentials or private export copy, and do not assume every Genie run has three children.

## 2. Consolidate the shared activity row and disclosure policy

- [x] 2.1 Extend the existing shared `ActivityItem` in-process contract only for required semantic icon, optional timing, and disclosure metadata; keep the recursive list/row/details owner and existing statuses. Verify `packages/js/ui/appkit/test/activity.test.ts` covers unknown/default rows, semantic icons, fatal-error visibility, and independent parent/child lifecycle.
- [x] 2.2 Implement one root/row disclosure policy with accessible root expand-all/collapse-all controls, stable per-row user overrides, automatic active-thought visibility through the compact root, and inherited choices for newly paged rows. Verify keyboard interaction, no reopen-on-chunk, completion/manual precedence, and nested-row behavior in component tests.
- [x] 2.3 Preserve 40-row paging, lazy `getChildren`/`renderDetails`, issue review, scroll-follow, and prepend anchoring; remove single-child shortcuts only where they bypass required headers/controls. Verify thousand-event and nested-payload tests count mounts and show root expansion does not realize unloaded pages.
- [x] 2.4 Remove `separate` and split-lane rendering from the presentation owner; update every in-repository caller, demo preference/menu/parser, and affected test, including the brand-generation consumer. Verify repository search finds no obsolete choice and an old stored value falls back to compact.
- [x] 2.5 Update shared Activity usage/API documentation for compact/expanded density, root control scope, manual disclosure precedence, and lazy bounds. Verify examples use the actual exported contract and focused tests/typechecking cover their callers.

## 3. Unify thinking and reasoning in native activity order

- [x] 3.1 Update `_assistant-activity.ts` to retain native event identity/provenance and ordered thought variants without flattening displayed Markdown or classifying ordinary progress by prose. Verify `assistant-activity.test.ts` and `tool-events.test.ts` cover mixed ordering, continuation segments, cumulative updates, and pre-tool text.
- [x] 3.2 Replace `InlineReasoning` with one shared thought constructor/body used by native reasoning and explicit thinking, with list-tree/brain icon configuration. Set omitted expansion to auto while preserving explicit false/true/auto and manual/root choices. Verify revised `thoughts-disclosure.test.ts` and `assistant-activity.test.ts` cover active opening, native end/answer-start collapse, error/cancel, and absence of a separate section.
- [x] 3.3 Configure the existing compact Markdown owner for smooth incremental thought/progress text and reuse its existing reveal configuration/link safety; do not add a caret or second parser. Verify `markdown.test.ts` plus component tests cover chunk extension without remount/reveal restart, fenced code, lists, and exclusion of result artifacts from thoughts.
- [x] 3.4 Update UI prop descriptions and the UI Mastra README for inline thought variants, default auto disclosure, and the retained explicit settings. Verify examples and tests no longer prescribe one trailing reasoning block.

## 4. Add producer-owned built-in presentation adapters

- [x] 4.1 Add one typed before/after-label adapter at the Mastra producer boundary using installed native tool/processor result types and shared count/plural validation. Verify focused tests cover `load_tool` positive/singular/zero/missing/invalid counts, running and unknown tools, structured `search_tools` search/auto-load/empty-loaded cases, and partial/failure precedence.
- [x] 4.2 Cover `SkillSearchProcessor` structured search/load results and `createSkillTools` text outputs through the same adapter contract. Verify tests distinguish `Skill ready` from invented new/already-loaded status, retain text and missing-file output, avoid prose-based failure inference, and do not invent activation state or counts.
- [x] 4.3 Compose optional semantic presentation metadata into the existing shared native progress envelope only where native fields are absent. Keep wire data Zod-owned and inferred, preserve existing parsing/default/unknown-key behavior, and derive native types rather than mirror them. Verify schema-boundary and published-import tests, including malformed and unknown semantic metadata fallback.
- [x] 4.4 Register the adapter once through supported native processor extension points in `agents.ts`, correlate updates by tool-call id, and reuse the existing writer/message persistence owners without wrapping tool execution. Verify the native registered/durable path emits before/after metadata once, preserves native output fed to the model, and does not fabricate execution start from a queued call.
- [x] 4.5 Persist and consume available presentation metadata through the native message path for completed, failed, resumed, and approval-suspended turns. Verify durable replay tests show the same known labels after reload, native errors/cancellation override success labels, missing old metadata degrades safely, and no browser collector or duplicate generic log row was added.
- [x] 4.6 Document the supported built-in labels and fallback semantics in the owning Mastra/UI guides with the producer-versus-renderer boundary. Verify documentation matches tested native output shapes and says `Loaded N tools`, never `Found and loaded` as the primary label.

## 5. Integrate neutral setup, model selection, timing, and motion

- [x] 5.1 Map existing foreground preparation/status parts and actual resolved model-route metadata to compact semantic rows using existing selection/name helpers. Verify `selected-model-pill.test.ts`, status/activity tests, and skill discovery tests cover vendor-neutral setup, delayed native discovery, real selected versus requested model, no duplicated summary/footer text, and visible failures.
- [x] 5.2 Implement one bounded per-turn timing projection and one shared ticking subscription for mounted timed running rows. Prefer native timing and use live monotonic observation only for actual running transitions; omit missing history/Genie timings. Verify controlled-clock tests cover parallel starts, queued/approval states, remount/reload, completion/error/cancel freeze, parent termination, and no extra collector.
- [x] 5.3 Reuse or extend the owning duration formatter for right-side timers and Thought/Reasoned completion labels, avoiding duplicated duration text. Verify fake-clock tests cover under 1s, exactly 1s, multi-second, invalid/negative/missing timestamps, and no repetitive timer screen-reader announcements.
- [x] 5.4 Extend the existing Activity CSS for compact inset/padding and restrained independent opacity pulse, with stable id-based phase/duration shared by an event's icon and active label. Verify tests cover parallel deterministic variation, generic spinner fallback, static pending/terminal states, and reduced-motion; visually compare to the HTML reference at the final validation checkpoint.
- [x] 5.5 Update owner-level documentation for truthful timing availability and motion/reduced-motion behavior. Verify examples do not promise historical durations or immediate setup rows without native evidence.

## 6. Reconcile Genie into the shared nested stream

- [x] 6.1 Refactor existing Genie message/attachment grouping into a pure child projection for the shared Activity model, keyed by native tool/message/attachment/artifact identity. Verify `tool-pill.test.ts` and `tool-events.test.ts` cover repeated cumulative progress/final snapshots, updated SQL, anonymous scoped artifacts, multiple queries/messages, and reused attachment IDs.
- [x] 6.2 Feed Genie thinking through the same thought constructor with omitted timing where absent; remove the second top-level thought append and superseded Genie-only presentation/disclosure paths. Verify each semantic thought/query/result appears once without a second header/Genie label or duplicated generic progress child.
- [x] 6.3 Render available Genie query/result payloads through existing SQL/statement/table owners without a new fetch or result cache. Verify history-only and live fixtures, partial errors, missing result data, and explicit raw payload inspection preserve native data and final-answer placement rules.
- [x] 6.4 Document the nested Genie behavior and retain direct Genie answer/diagnostic contracts unchanged. Verify relevant Genie presentation and diagnostic tests still pass and no unplaced table/visualization or unauthorized history link appears.

## 7. Simplify payload chrome and preserve native content capabilities

- [x] 7.1 Consolidate input/output section construction and configure the existing recursive `RecordPreview` owner so its minimal braces view control sits in the payload header. Verify `record-preview.test.ts` and `tool-pill.test.ts` cover nested JSON-in-string formatting, raw switching, link safety, preview bounds, no duplicate JSON icon/label, and no arrow below the control.
- [x] 7.2 Render true empty object input/output as plain Request/Empty response, remove tab chrome with no meaningful alternate payload, and omit disclosures that only repeat adapter labels/status. Verify pending output, undefined/null, arrays, empty strings, string braces, failure payloads, and truncated previews remain distinct and inspectable.
- [x] 7.3 Route every event SQL/Markdown/structured result to the existing `SqlBlock`, Markdown, DataGrid, and statement-presentation owners, including nested Genie details. Verify formatter tests cover SQL raw fallback/copy, Markdown safe links/streaming, sortable raw numeric/date values, columns and CSV, and confirm the mockup's plain table/embedded bundle is not imported.
- [x] 7.4 Tighten only the gap before the existing approval card and retain existing footer action composition. Verify approval-summary/readiness tests, `chat-approvals.test.ts`, footer/export/diagnostic tests, and activity-only failed-turn tests preserve their permissions and controls.
- [x] 7.5 Update the owning content-rendering documentation with these behavior changes and retain existing formatter APIs wherever possible. Verify links and published examples, and document any necessary owner-level API extension rather than adding a caller-specific wrapper.

## 8. Complete the cross-cutting audit and integration validation

- [x] 8.1 Complete the ownership/DRY audit notes with before/after source locations and evidence for shared elements and construction logic; explicitly verify one thought implementation and one recursive tree across ordinary and Genie events. Verify no unresolved duplicate owner remains for the concern list in `design.md`; remove superseded code/callers rather than preserving aliases.
- [x] 8.2 Run `bun run slop:review` using the repository-owned configuration and review findings semantically against the owner map. Verify new overlap findings are resolved and unrelated baseline findings are recorded separately; do not treat scanner success as proof of repository-wide DRY conformance.
- [x] 8.3 Run focused suites/typechecks for the changed UI, shared-wire, node Mastra, and demo preference consumers using the repository's isolated runner, then relevant integration/build lanes. Verify documented public imports, generated artifact freshness if source ownership changed, and preserve/report unrelated failures without fixing them.
- [x] 8.4 At a stable checkpoint, batch browser review of desktop and 390px layouts, long/nested scrolling, root and individual disclosures, keyboard/focus/touch targets, active/manual/finished thoughts, parallel clocks/pulse, reduced motion, empty/nonempty payloads, approvals, footer, and reload/error/cancel parity. Verify console output and capture final evidence; do not claim live behavior solely from static markup tests or restart a demo without authorization.
- [x] 8.5 Verify `backlog/docs/work/changes/compact-chat-event-stream/event-mockup.html` still opens directly with no server/network assets, run `bun run docs:link-check` and `backlog/docs validate compact-chat-event-stream --strict`, and reconcile implementation notes with actual validation. Verify package docs describe shipped behavior, production formatters remain authoritative, and no release/deployment action was taken.

## Workflow follow-up

- [x] 9.1 Correct the Genie raw-first regression: semantic children lead on expansion, native payloads require a separate trailing shared disclosure, and output-only wrapped history uses the same adapter. Verify mounted live/history/terminal/root-disclosure behavior and desktop/390px parity with the mockup.
- [x] 9.2 Clarify the native Code Mode namespace boundary after the reported `external_get_space_description` call failure. Verify generated sandbox declarations remain intact and routing instructions require exact catalog loading/direct names.
- [x] 9.3 Restrict automatic thought expansion to already-open parents, including nested Genie calls. Verify streaming chunks/completion never open a closed root or parent and manual choices remain authoritative.
- [x] 9.4 Remove redundant model-selection status production and reconcile the same correlated status from existing history against the native route. Verify one actual selected-model row without hiding unrelated setup.

## 10. Recorded application parity corrections

- [x] 10.1 Reuse the Genie lamp and ordinary tool icons, keep raw inspection secondary, and move full questions into details. Verify semantic icons and independent pulse/reduced motion in the application.
- [x] 10.2 Preserve native Agent Mode operation status and query-output relationships at the shared contract owner. Reconcile statement-linked results, separate thought/query IDs, narrative parts and cumulative snapshots using representative deterministic fixtures.
- [x] 10.3 Render typed native preview rows with the existing DataGrid and statement presentation, preserving original values, preview bounds and controls without new fetches or caches.
- [x] 10.4 Configure the installed tabs owner for one compact themed Request/Response panel when both payloads are meaningful. Verify empty objects, absent output, null/arrays/strings, recursive JSON, errors and keyboard operation.
- [x] 10.5 Keep Activity as the root label with concise subordinate operation context, semantic counts and a reliable right-aligned total timer. Freeze terminal timing and omit unavailable history.
- [ ] 10.6 Validate the completed batch through native application projection/replay, not a component-only harness, including live/terminal Genie, parallel work, closed/open roots, footer, approvals, desktop/390px and reduced motion. Identify Render Data from native events before changing waiting/fallback logic.
- [x] 10.7 Update the bug outcomes, current behavior documentation and focused ownership audit with actual evidence; retain unverified acceptance items explicitly.
- [x] 10.8 Place one JSON toggle on the compact Request/Response tab row, make Genie Details structured-first, recursively collapse sole-field payload envelopes only in structured views, and retain the exact raw document. Reuse the shared copy control on code and raw JSON with sticky hover access, keep numeric citations together, and verify focused tests plus desktop/mobile application behavior.

- Present implementation and validation results for user review; keep the change open if required work remains.
- Sync/archive through the OpenSpec workflow only after implementation and validation are complete.
- Release or deployment requires separate explicit authorization; this plan does not lift any hold.
