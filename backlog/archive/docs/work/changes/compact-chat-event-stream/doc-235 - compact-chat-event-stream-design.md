---
id: doc-235
title: compact-chat-event-stream - design
type: other
created_date: '2026-12-11T22:45:54Z'
updated_date: '2026-12-11T22:59:04Z'
---
# Design

## Context

See [proposal.md](doc-237%20-%20compact-chat-event-stream-proposal.md) for motivation and the [behavior delta](specs/chat-event-stream/doc-238%20-%20compact-chat-event-stream-specs-chat-event-stream-spec.md) for acceptance criteria. The [standalone mockup](../../../../../docs/work/changes/compact-chat-event-stream/event-mockup.html) is a visual reference, not production component source. It opens with `file://` and requires no server. Its embedded native formatter bundle is a frozen preview; do not copy that bundle into a package or regenerate application components from its fixture renderer.

### Inspected owners and differences from the reference

Paths below are relative to the repository root.

| Concern                      | Existing owner and observed behavior                                                                                                                                                                | Planned change                                                                                                                                                                                         |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Recursive activity           | `packages/js/ui/appkit/src/react/activity.tsx`: `Activity`, row/details/list construction, lazy children and details, 40-row pages, issue filtering, scroll-follow and prepend anchoring            | Extend the existing row/tree/disclosure owner. Do not create a Mastra-specific replacement tree. Remove separate lanes.                                                                                |
| Activity styling             | `packages/js/ui/appkit/src/styles.css`: row sizing, status spinner, label opacity animation, reduced-motion handling                                                                                | Reuse these selectors/tokens for density, semantic icons, and independently phased pulse.                                                                                                              |
| Native activity mapping      | `packages/js/ui/mastra/src/react/_assistant-activity.ts`: native parts in order; status upsert; native reasoning becomes thought; pre-tool text remains progress                                    | Preserve native provenance, add semantic thought variant, and stop adding a second top-level Genie thought extracted from tool output.                                                                 |
| Separate reasoning           | `packages/js/ui/mastra/src/react/assistant-activity.tsx`: filters thoughts out, renders operations through `Activity`, then a separate `InlineReasoning`                                            | Remove this independent row/disclosure path. Build both thought variants through the same shared construction path.                                                                                    |
| Tool detail and progress     | `packages/js/ui/mastra/src/react/tool-pill.tsx`: `toolActivityItem`, Genie message/attachment grouping, source previews, raw payload disclosures, bounded payloads, generic event logs              | Keep useful extraction and bounds; replace nested bespoke presentation with children of the existing activity tree. Reconcile semantic rows once, not again in raw logs.                               |
| Reasoning extraction         | `packages/js/ui/mastra/src/support/tool-events.ts`: `compactReasoningText`, `toolReasoningSections`, live/persisted merging                                                                         | Avoid destructive flattening of native Markdown; retire content-based presentation deduplication where native identities exist. Keep actual result artifacts out of thoughts.                          |
| SQL / Markdown               | `packages/js/ui/mastra/src/react/markdown.tsx`: `SqlBlock` uses `sql-formatter`, Spark dialect, Shiki, raw fallback and copy; `AssistantMarkdown` and `ToolMarkdown` use Streamdown and link safety | Use these owners inside events, even when the mockup only shows plain code or simplified text. Configure the existing compact Markdown path for smooth streaming rather than introduce another parser. |
| Tables                       | `packages/js/ui/mastra/src/react/data-grid.tsx` and `src/support/statement-presentation.ts`: sorting, columns, CSV, raw-value-preserving value and header formatting                                | Reuse these for structured event results. The mockup's unformatted numeric/plain HTML table is not the target. Keep compact Markdown tables on their existing native table path where appropriate.     |
| Recursive JSON               | `packages/js/ui/appkit/src/react/record-preview.tsx`, highlighted-code and browser-record support: recursive JSON-in-string interpretation, structured/raw view, safe links                         | Expose/configure the owning formatter's header toggle; do not add a second JSON parser or separate raw-view state in each caller.                                                                      |
| Approval and answer actions  | `packages/js/ui/mastra/src/react/bubbles.tsx`: readiness-aware approval, existing footer actions and selected-model metrics                                                                         | Change preceding gap only. Preserve all approval logic, action eligibility, and diagnostic authority.                                                                                                  |
| Model metadata               | `packages/js/ui/mastra/src/react/selected-model-pill.tsx` plus shared model-route parts                                                                                                             | Reuse the selection projection and friendly-name policy, not a parallel model-name formatter.                                                                                                          |
| Native event contracts       | `packages/js/shared/mastra/src/wire.ts`: tool progress, status, model-route data parts                                                                                                              | Compose optional generic metadata here only for fields absent from native data; use Zod descriptions and inferred types.                                                                               |
| Producer status              | `packages/js/node/appkit-mastra/src/writer.ts`, `_skill-progress.ts`, `agents.ts`                                                                                                                   | Emit semantics at their owner. Existing skill-scoping progress is delayed 300ms to avoid cached-operation flashes; do not invent immediate setup rows for work that did not emit one.                  |
| Public presentation controls | Shared `ActivityPresentation`, UI `ChatViewProps`, `packages/demo/client/src/chat-preferences.tsx`, and brand-generation activity caller                                                            | Remove the obsolete separate-lanes choice and update all callers/tests. Keep explicit reasoning expansion controls.                                                                                    |

The inspected `ToolEvent` projection has no per-call timestamps. Foreground status data currently has stable id, label, status, and detail, but no semantic icon or timing. Accurate historical per-event duration is therefore not universally available; the implementation must omit missing timing rather than derive it from turn duration.

The installed `@mastra/core` is 1.86.0. Its public processors expose `processOutputStep` before tool execution, `processToolResult` after a successful execute return, `processOutputStream`, request-scoped processor state, and a native custom writer. Native built-ins are owned by `ToolSearchProcessor`, `SkillSearchProcessor`, and `createSkillTools`; their execution must remain untouched.

## Goals / Non-Goals

**Goals:**

- One UI owner for recursive rows, one thought constructor/body, and one policy for disclosure, timing display, running pulse, and payload sections.
- Domain adapters supply semantic data and before/after labels. The generic renderer knows no Mastra tool names or service-specific prose.
- Live and replay use the same projections; formatting, provenance, errors, and performance safeguards survive the density change.
- Finish with a documented ownership/DRY audit of both visual elements and the logic that creates them.

**Non-Goals:**

- Reimplementing Mastra processors, tool search/loading, skills state, tool execution, approval gates, or direct Genie answer composition.
- Adding a second event bus, client event collector, result cache, formatter, table implementation, animation library, or fallback dependency.
- Copying the mockup's DOM-building JavaScript, embedded bundle, content heuristics, fixture timestamps, or simplified table into production.
- Changing tool results fed to the model, adding persistence of reasoning the provider did not expose, fetching new result data solely for this layout, or exposing hidden reasoning.
- Deployment, release, demo restart, or production application during this planning request.

## Decisions

The Genie adapter places native request/response inspection in a trailing,
initially closed shared activity row. Opening its parent must reveal semantic
thought/query/result rows without mounting a raw response first. Root expand-all
still applies to this row; no independent disclosure state or renderer is added.

The recorded application parity follow-up retains Activity as the root label,
with subordinate current-operation context and reliable total elapsed time.
Raw snapshot volume is diagnostic data, not a step count. The Genie adapter
reuses the launcher lamp artwork. Native Agent Mode item status and call/statement
relationships stay in shared Genie contracts; they distinguish independently
completed queries, streamed results and narrative parts. Typed previews use
DataGrid. Payloads with two meaningful sides use the installed accessible tabs,
styled with muted text and a small active indicator; empty-object placeholders
remain plain sections.

### 1. Extend shared Activity and remove superseded paths

Extend `ActivityItem` only with the in-process presentation fields required for caller-supplied semantic icon, optional timing, and disclosure policy. These fields remain React/in-process contracts, not duplicate Zod wire models. Translate wire metadata into this owner at the Mastra boundary. Share status, error precedence, and icon/pulse rendering at the row level.

Keep compact and expanded density choices; remove `separate` from the public union, its split-lane branches, demo preference, documentation, and tests. Parse an old persisted preference as the supported default at the existing preference parser; do not keep a compatibility mode or alias. Review the brand-generation activity caller because it shares these controls.

Keep closed roots and nested operations closed when a thought starts. Automatic thought disclosure applies only inside an already-open parent. A manual row or root choice takes precedence. Preserve the existing root summary, counts, issue review, fatal-error visibility, paging, and follow-scroll behavior without repeating the latest row text in multiple places.

**Alternative rejected:** A new `EventStream` component copied from the HTML would duplicate recursive rows, payload mounting, errors, and bounds. Retaining `InlineReasoning` would keep a second disclosure/lifecycle owner and violate the approved inline design.

### 2. Use one thought construction and disclosure policy

Native AI SDK reasoning becomes the reasoning variant; only an explicit typed thinking event becomes the thinking variant. Both call the same thought-to-activity constructor and render the same existing compact Markdown body, differing in semantic icon, active/completed word forms, and optional timing availability. Genie thinking uses that exact path with timing omitted when unavailable.

Preserve Markdown rather than applying the current all-lines-to-one-paragraph transformation to displayed thought content. Separate true thought extraction from the rule excluding intermediate query-result artifacts. No prose classifier may turn progress into reasoning.

Change the omitted `expandReasoning` default to `auto`. Explicit false initializes closed and disables automatic opening; true initializes open; auto opens while streaming and collapses at native completion or answer start. Manual row choices take precedence for the row's lifetime, including completion. A root all-open/all-closed choice applies across nesting and subsequently paged rows until changed. Unrelated JSON node expansion and approval controls are outside this scope.

One shared disclosure state policy resolves root override, per-row user choice, and automatic default. It must use stable operation identities, not a separate effect per semantic kind or text chunk. Root disclosure changes must not eagerly execute `getChildren` for unloaded pages. Remove single-child bypass behavior where it hides the needed thought header or makes root collapse ineffective.

**Alternative rejected:** Separate Thinking and Reasoning components with synchronized effects would duplicate lifecycle logic and drift. Per-chunk reopening would override the user's manual collapse.

### 3. Keep built-in before/after labels at a typed semantic boundary

Add a narrow producer-side presentation adapter for known Mastra built-ins, registered once alongside native processors in `agents.ts`. One function resolves the before label and another branch of the same adapter resolves the after label from native output and lifecycle; shared plural/count validation applies across adapters. Use native processor extension points rather than wrapping or replacing built-in tools.

Derive result types from installed Mastra public processor/tool types where exposed; do not copy their schemas. Validate unknown values at the serialized boundary with the smallest necessary composed schema. If the native output shape changes or fails validation, retain the producer label and original payload. The adapter returns serializable semantic metadata, never React or execution state.

Publish this through the existing native tool-progress data-part envelope, correlated by native tool-call id. Extend that owning envelope with optional, documented presentation metadata when necessary; use one shared schema for label/icon/context metadata rather than unrelated string maps. Before/after metadata updates the same row and does not also create a generic log child containing the same label. Custom producers may provide the same generic semantic metadata without registering a renderer-specific label map.

Native `processOutputStep` indicates an upcoming tool call, not proof that execution has started. It can supply the before label but must not start an execution timer. `processToolResult` receives successful execute returns; a returned `{success:false}` still requires semantic failure handling. Native thrown errors, cancellation, and approval suspension continue to determine lifecycle through their existing owners. Presentation adapters do not mark unexecuted or suspended tools complete.

| Native family                         | Before / fallback                   | Evidence-based completed label                                                                                                                                                                                 |
| ------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `load_tool`                           | `Load Tool`                         | `Loaded N tools` only for successful positive safe-integer `loadedCount`; singular at one; zero/missing/invalid/already-loaded-without-count retains fallback                                                  |
| `search_tools`                        | Existing producer search label      | Search-only `results.length` gives `Found N tools` / `No tools found`; auto-load uses positive `loaded.length` for `Loaded N tools`; a present empty `loaded` list never implies that all found results loaded |
| `search_skills`                       | Existing producer search label      | Structured search results supply `Found N skills` / `No skills found`                                                                                                                                          |
| `load_skill`                          | `Loading skill` / existing fallback | Structured success gives `Skill ready`, with supplied `skillName` as useful context; do not parse the message to distinguish already/newly loaded                                                              |
| `skill`, `skill_search`, `skill_read` | Native/contextual label             | Preserve text output; no invented count, persistent activation state, or prose-based error classification                                                                                                      |

Failure, cancellation, and partial-success evidence takes precedence over a positive-count label. Preserve unresolved targets, warnings, already-loaded details, and the original payload when they add information. Unknown tools never acquire built-in semantics just because a result has `count` or `success`.

Persist available presentation metadata through native message processing, following the existing model-usage/trace-message persistence owners and testing the real durable path. A transient `writer.custom` emission alone is not proof of replay persistence. Stored older messages without this metadata retain their existing generic fallback; do not add a second browser reconstruction collector or migrate stored tool results.

**Alternative rejected:** Name/count switches inside `ActivityRow` or `tool-pill` make the renderer a service-specific semantic owner. Wrapping native tool execution risks changing loading, approval, and error behavior. Parsing human-readable Mastra messages invents unsupported distinctions.

### 4. Use shared lifecycle timing and restrained independent pulse

Use available native event timing first. A live first-observation monotonic timestamp may supply a session-only duration when a true running transition is observed, but must not be presented as historical execution timing. Do not start clocks from a remounted row, a queued tool call, a requested model, or a historical running-looking part. Unknown starts remain untimed.

Maintain any live observation state once per native turn projection keyed by event identity, not inside individual row renderers. Store only bounded timing metadata for the active turn, not copies of raw events. Use one shared ticking subscription for mounted running rows and stop it when no timed events run. Freeze clocks at native completion/error/cancel, and reconcile parent termination with unfinished child state without turning it into success. Approval waiting must not be relabeled as tool execution.

Use the existing metric-duration formatting where it fits; share one thought-completion label policy. Below 1s use `Thought` / `Reasoned`; with reliable duration use `Thought for 3s` / `Reasoned for 3s`. Do not show a second right-side duration when it already appears in the completed thought label.

Extend the current opacity animation rather than introducing a gradient shimmer. Reference values are opacity 0.42–1, 1.65–1.90s, with a deterministic id-derived negative phase offset and small duration variation. The event's icon and optional active label share its phase; concurrent events differ. Do not randomize on rerender. Known tool/skill/thought/Genie icons pulse; unknown active events use the existing spinner. Pending and terminal rows are static. Reduced-motion disables both motion paths; live time text stays outside repetitive screen-reader announcements.

**Alternative rejected:** An interval per row and local start-on-mount clock would inflate historical durations and restart on disclosure. One synchronized pulse masks parallel activity; random values computed during render make animation jump.

### 5. Adapt Genie into the same recursive activity model

Refactor existing Genie progress grouping into a pure projection producing ordinary `ActivityItem` children. Retain native message and attachment identity, first-seen order, updated SQL snapshots, and visible errors. Use a composite identity scoped by tool call, Genie message, attachment, and artifact kind; query IDs from separate messages must not collide.

Live progress and completed native output enrich the same children, including a result only when native data is available. Use existing statement/data-grid composition; do not add an automatic statement fetch to make the reference fixture look complete. Anonymous artifacts require a deterministic, scope-limited projection slot, never global text equality. Retire redundant top-level Genie thought extraction and nested bespoke disclosure components once their callers use the shared path.

Do not show the same semantic artifacts again as ordinary raw progress rows. A trailing, initially closed Details row exposes complete request/response fields through the bounded formatter, starting structured rather than raw-first. Give that row its own document-style event icon rather than reusing the braces icon reserved for the JSON view control. One braces control on the Request/Response tab row switches the active side to full raw JSON. Do not render a second formatted thought/query/result tree from the output object.

Show one Genie icon with a useful operation/question label; do not repeat the word Genie solely to explain that icon. Thought, query, and result child rows use the ordinary shared row/payload construction. The supplied run's 19 progress records are evidence of repeated snapshots, not a rule that every Genie run must have exactly three children.

Preserve the existing [direct Genie answer contract](../../../../../docs/specs/direct-genie-presentation/doc-261%20-%20Specification-direct-genie-presentation.md) and [diagnostic navigation contract](../../../../../docs/specs/chat-diagnostic-navigation/doc-256%20-%20Specification-chat-diagnostic-navigation.md). Nested tool details do not authorize an unplaced result in the answer, a new history link, or changed trace ownership.

**Alternative rejected:** A Genie-only nested stream widget or hard-coded three-child reduction would duplicate shared UI and discard multiple-query, multi-message, and error cases.

### 6. Reuse content renderers and simplify payload chrome at the owner

- SQL: render through `SqlBlock` and existing source/highlight owners; preserve formatter failure/partial-query fallback and copy.
- Markdown/README-style content: reuse `ToolMarkdown` / `AssistantMarkdown`. Add an existing-owner streaming option where required, sharing reveal configuration. No trailing caret. Preserve existing safe-link behavior.
- Structured results: reuse `DataGrid`, statement value formatting, sorting on raw values, column controls, and CSV export. A compact event container must not force tables into the HTML reference's numeric/plain table presentation.
- Recursive JSON: use `RecordPreview`, its nested-string parser, and existing bounds. Its controlled view and shared braces control allow a parent tab toolbar to own one view switch. The structured row owner recursively collapses sole-field conventional payload envelopes, including nested array items; raw JSON retains the source exactly and siblings stop collapse.
- Payload chrome: one section constructor handles the active Request/Response panel. The tab bar also owns its braces control, without another Input/Output label or extra vertical row; its theme-token tint, medium-weight selected label and underline borrow the table-header treatment, with only a small gap before the compact body. Lone payloads keep their existing header. Only a true empty object becomes plain `Request` / `Empty response`. Missing output, errors, null, arrays, strings, and truncation remain distinct. Use no tab bar when either side would contain only an empty-state placeholder. Avoid a disclosure that only repeats a completed adapter label.
- Density: AppKit Table and the current DataGrid retain sorting, column controls and CSV. Event-detail instances opt into compact header/cell/toolbar sizing through a presentation prop; final responses keep their default dimensions. Both use the existing themed surface and medium-weight headers rather than separate colors or a new table owner.

The scratch formatter bundle and plain fixture tables are expressly non-authoritative for these details. This applies inside nested Genie, generic tools, setup details, and thoughts, not only the final answer.

**Alternative rejected:** Local raw-JSON parsing, plain HTML result tables, or custom SQL highlighting would remove existing capabilities and create parallel formatting policy.

### 7. Treat DRY and ownership review as an acceptance gate

Audit both the rendered elements and the functions that construct them. Produce an ownership/reuse table with inspected locations, removed duplicate paths, retained distinctions, and test evidence in this change's implementation notes. Complete it before marking tasks finished. Structural scanning supplements semantic review; it cannot prove absence of duplicate policy.

The audit must leave no unresolved duplication of row trees, thought construction, lifecycle/disclosure effects, timing, pulse, payload section chrome, raw/structured view state, count/pluralization policy, Genie snapshot reconciliation, Markdown parsing, SQL formatting, table formatting, or approval/action controls within the touched flow. Differences must be configuration or explicit native-data adapters of the owning implementation.

Specific removal targets are `InlineReasoning`'s independent UI/effects, split-lane construction, a second Genie thought append, superseded Genie-only sub-disclosures, redundant semantic raw-progress rows, and duplicate input/output chrome. Retain native domain extraction where it is genuinely distinct from rendering. Do not merge unrelated producers merely because both emit a status.

Run the repository's configured review through `bun run slop:review`; inspect its findings against the owner map. Report pre-existing unrelated findings separately. Do not claim that a passing scanner certifies the whole repository has no DRY violations.

## Risks / Trade-offs

- [Existing instructions and tests mandate a separate collapsed reasoning block] → Update the relevant `AGENTS.md` rule (now in `packages/js/ui/mastra/AGENTS.md`) before production edits, then revise the UI prop documentation and affected tests together. Leave that rule unchanged during planning.
- [Shared Activity has non-chat consumers] → Exercise brand-generation and other callers; remove `separate` deliberately as a lockstep API change, retaining compact/expanded behavior and bounded history.
- [Native tool presentation data is streamed but not persisted] → Test real native durable message processing, approval suspension, failed turns, and replay before accepting the adapter. Do not make a browser-only fallback collector.
- [Per-event timestamps are absent in some native data] → Show session timing only from observed live running transitions; omit ungrounded historical timing. Reliable metadata can be persisted through native owners without inventing an execution clock.
- [Root expansion mounts too much] → Apply policy only through the paged lazy tree, keep preview limits, and test thousand-event input with render counters.
- [Genie content is repeated or lost across snapshots] → Test distinct message/attachment scopes, cumulative updates, output-only history, anonymous artifacts, repeated final snapshots, and partial failures using sanitized native fixtures.
- [Tighter spacing harms touch/focus or clips long controls] → Validate desktop, 390px, keyboard-only, reduced motion, long labels, and nested scroll. Preserve useful target size while removing surrounding whitespace.
- [Native Mastra built-in output changes] → Derive from the installed owner, check serialized inputs, preserve raw result and fallback label, and include native registration-path regression tests.

## Migration Plan

1. On explicit implementation authorization, first update the conflicting repository instruction, then implement within the inspected owners. Preserve unrelated dirty work.
2. Remove the separate presentation option and all in-repository callers/tests in the same lockstep change. The existing persisted preference parser falls back to compact for removed values.
3. Make presentation metadata optional and additive at the existing shared wire boundary. Old messages remain readable with generic labels and missing timing; do not rewrite historical tool output.
4. Validate component/contract/native durable paths, then run one stable browser review batch. Do not start a server or restart the user's demo without separate authorization; use the existing local session if available and authorized.
5. Keep `backlog/docs/work/changes/compact-chat-event-stream/event-mockup.html` as the approved visual reference; update package documentation for actual behavior after implementation. Archive/sync this change only when implementation and validation are complete.
6. If an implementation must be rolled back, revert its changes as a coherent set, including instruction/default changes and wire producers/consumers. Do not introduce deprecated aliases, leave half-enabled adapters, or discard persisted messages. Release and deployment remain separate user actions.
