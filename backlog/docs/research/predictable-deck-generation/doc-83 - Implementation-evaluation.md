---
id: doc-83
title: Implementation evaluation
type: other
created_date: '2026-12-11T22:44:04Z'
updated_date: '2026-12-11T22:47:55Z'
---
# Implementation evaluation

Date: 2026-12-09

This evaluation covers the superseded packaged-skill integration, not the native
runtime and MCP Skills migration. See the [current answer](doc-86%20-%20Predictable-deck-generation.md#current-answer).

## Supplied baseline

The supplied event excerpt contains 29 `start-step` markers and 41 top-level tool calls, including 7 Code Mode calls. It already includes parallel calls. The excerpt does not contain a complete span waterfall or a comparable end-to-end duration, so it does not support a latency reduction claim.

Observed detours included two missing skill names, repeated tool discovery, an undeclared target field, and use of an unrelated deck as staging before restore. The implementation tests replay those failure boundaries through the published skill and native Mastra path: the actual `dbx-tools-slides` skill activates without an alias, native input rejects `deckId` on a bound read, target mismatch causes zero mutations, and final validation remains behind the last revisioned write.

## Published consumer fixture

The focused fixture used the packed `@dbx-tools/appkit-slides` package relocated under a consumer `node_modules`. It imported the package root, found `dbx-tools-slides`, activated it, and read `references/batching.md`. An explicit post-compile smoke applied the release manifest transform and verified the compiled package entry point and packaged assets. The regular correctness test does not require stale `lib` output.

The deterministic native Mastra fixture used two tool-search processor passes: one multi-tool load followed by activation and reference read. These are processor fixture operations, not measured provider/model steps. Executable QuickJS fixtures joined independent reads with controlled promises, carried revision 7 to 8 to 9 across dependent writes, held final validation/lint until the write resolved, and made no mutation after a created target differed from the bound target.

## Neutral native authoring smoke

The smoke used released dbx-slides `v2026.12.8-dbx.16`, `createSlidesSidecar`, a random loopback port, and isolated temporary file storage. It did not mutate a user deck. Native `deck_create` created `neutral-editorial-smoke` from `blank`; six revisioned `deck_insert_slide` calls added neutral argument, comparison, architecture, scorecard, timeline, and closer relationships with editable native text/rules. A subsequent native `deck_update_slide` changed the argument title and notes in place, carrying revision 6 to 7. The final native identity was revision 7 with 7 slides, 6 canvas slides, 0 HTML blocks, and 0 assets.

The direct native smoke made 14 top-level native calls with no Code Mode wrapper or nested calls. Native validation passed at revision 7 with no issues. Full static/rendered lint reported only six severity-1 `layout/freeform` polish notices; it reported no severity-2, severity-3, or overflow findings after the active theme type ladder was used. Native template discovery returned no saved templates and defaulted to `blank`, so the unavailable-template fallback was exercised. Render/review was not exposed through this connection's discovered MCP tools, so visual review and user acceptance remain pending and are not described as passed.

A service-principal model smoke used the installed model client rather than a hard-coded endpoint. Across two turns it made 7 model steps and 9 top-level calls: 2 `load_tool`, 2 `skill`, 2 `deck_get_info`, 1 `deck_get_slide`, 1 `deck_validate`, and 1 `deck_lint`. The requested write did not execute during this standalone model fixture; it is not counted as successful authoring. Therefore the deterministic revision fixture and direct native smoke provide the mutation evidence. The second turn correctly reported validation, lint findings, and unavailable visual review. Mastra reported 515,019 aggregate input tokens, 638 output tokens, and 358,220 cached input tokens across these turns. These include the large native tool catalog; this is not evidence of token savings. No Code Mode call occurred in this model fixture, so its Code Mode nested-call count is zero; internal provider operations were not separately measured. This model smoke is not comparable latency evidence: its inputs and approval path differ from the supplied baseline, and provider spans were not captured for a latency comparison.

## Follow-up: created target remained unbound

The later supplied deployed export for turn
`b588e19d-a522-470b-a45d-ff851b55983f` showed a successful `deck_create`
followed by a default-bound `deck_get_info` that still named `dbx-tools`,
revision 204. No content write followed. The guidance avoided another
wrong-deck mutation but did not make unattended creation complete.

The native owner now exposes per-call `targetDeck` routing, and the packaged
skill carries the created id through subsequent operations when that field is
discovered. Local native protocol tests and a cold/warm `SlidesPlugin` plus
`registerMCP` smoke authored visible content on a newly created deck, validated
revision 1 and preserved the original deck and native approval policy. These
are direct tool checks, not a successful autonomous model or deployed test.
The later local demo used the dbx-slides checkout through `bun run server`;
direct native MCP protocol calls created and authored a separate target,
validated revision 1, and left the session default unchanged. A demo-only
deployment completed, but its autonomous model and approval path remains
unverified. The earlier model-smoke limitation above still applies. See the
[active defect](../../work/bugs/doc-67%20-%20Created-slide-deck-receives-no-content-writes.md)
for evidence, test boundaries and publication requirements.

A later local Phoenix trace reached the new `hello-world` target but submitted
`/mark: null` for a title slide that requires a mark object. Native validation
rejected the mutation without changing revision 0. The native reducer now
prioritizes the invalid-field finding over its secondary missing-title
reference finding, and the host reference warns against clearing required
fields. The 71-test reducer suite passed, along with schema typechecking,
changed-file lint, and formatting. This is error-recovery coverage, not a
successful autonomous authoring result.

## Composition comparison

The neutral fixture exercises native editability, an outer grid, shared type/spacing, title hierarchy and semantic text/rule colors. Its minimal text-first architecture and timeline are not evidence of full Northstar composition parity. The packaged reference explains layered connectors, tabular alignment and timeline baselines; native template discovery and visual review must still confirm fit for a particular authored deck. No customer assets or fonts were copied, and no brand application is claimed for the neutral Simple-theme deck.

## Validation

Focused slides, generator saved-brand reuse, and approval rendering checks cover the changed owners. Source compilation passed. The test-source TypeScript invocation reached existing stream-type errors in `appkit-mastra/src/chat.ts`, `follow-up-suggestions.ts`, and `genie/src/_sse.ts`; no remaining diagnostic was in the changed slides tests. These cross-package errors are not fixed by this change or reported as a passing full-workspace typecheck.

## UI verification

A local browser probe at the running demo origin exercised the approval component before and after the summary promise resolved. Before resolution, the accessibility tree showed one loading status and no Approve/Deny buttons; after resolution, it showed the question, collapsed raw details, and both buttons. At a 390px viewport the same controls remained present. An earlier reasoning probe used the then-requested expanded default. The final follow-up probe verified the superseding `expandReasoning` behavior: default false keeps one block after events collapsed with a native streaming spinner; `auto` reveals arriving reasoning, collapses on answer text, and preserves a manual reopen across later chunks. The 390px viewport retained the same controls. An open operation payload also stayed visible after the event append. The probe was temporary and was removed; it did not approve a real tool or mutate a user deck.

## Boundaries

- Programmatic native validation passed for the isolated smoke deck.
- Native lint findings are reported above without filtering.
- Visual review was unavailable on the discovered MCP surface and remains pending.
- User acceptance remains pending.
- No speedup or latency percentage is claimed.

## Latest local UI follow-up

At 390 by 844 pixels, the persistent page assistant rendered below the app
header without a Close action. Its conversation toggle replaced the logo in
the shared header, and the drawer opened and closed without a second toolbar.
The launcher variant rendered the same compact header with a Close action;
closing and reopening restored the conversation. A development hot-update
temporarily invalidated the assistant context; a fresh page load recovered.

The approval fixture exposed only the title and loading status until its
controlled summary promise resolved, then exposed a separate description,
collapsed request details, and decision buttons. The entire UI-Mastra suite
passed 271 tests, and UI source, test source, and demo client typechecks passed.

The demo remains a local validation target, not an accepted autonomous deck
result. The external-checkout watcher fixture passed, but the real checkout's
initial scan was slow and a live source change did not produce a confirmed
restart. Automatic local source reload therefore remains unverified. The local
runtime also returned a workspace input-token rate-limit error for
`databricks-claude-opus-5-5`; that is not a native slides validation error.
