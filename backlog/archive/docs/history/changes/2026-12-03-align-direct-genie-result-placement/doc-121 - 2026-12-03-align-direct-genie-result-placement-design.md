---
id: doc-121
title: 2026-12-03-align-direct-genie-result-placement - design
type: other
created_date: '2026-12-11T22:44:31Z'
updated_date: '2026-12-11T22:58:33Z'
---
> Imported supporting material for [TASK-6](../../../../tasks/task-6%20-%202026-12-03-align-direct-genie-result-placement.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See `proposal.md` for motivation and `specs/direct-genie-presentation/spec.md` for the behavior contract.

Direct Genie projects Agent Mode messages onto the Mastra chat wire in `@dbx-tools/appkit-mastra`. `genieAnswerText()` currently performs two different operations:

1. It walks text attachments, preserving narrative and replacing explicit visualization placeholders with UI markers.
2. It walks every query attachment afterward and appends a data or visualization marker for any statement not placed during the first pass.

The second pass is the divergence. It also appends query descriptions and discards Agent Mode's Markdown query-output artifact on the assumption that a native table will always replace it. Live completion and history both call the same composer, so the behavior appears consistently but incorrectly in both paths.

The existing activity/tool projection already carries query execution, SQL progress, result counts, and related reasoning outside the answer body. The UI marker renderer and statement-fetch routes do not need a new contract.

## Goals / Non-Goals

**Goals:**

- Make answer-body composition reflect only final narrative output and explicit visualization placement.
- Preserve AppKit and image visualization modes at explicitly placed locations.
- Keep live and historical projection identical by retaining one answer composer.
- Keep query execution details in the existing Genie activity presentation.

**Non-Goals:**

- Change Genie query execution, cancellation, identity, statement fetching, or visualization download behavior.
- Change marker syntax, browser routes, or shared wire schemas.
- Add a consumer-specific flag that restores automatic table insertion.
- Reproduce or infer private native Genie UI heuristics beyond the placement metadata Agent Mode returns.

## Decisions

### D1. Treat final output parts as the answer-body authority

`genieAnswerText()` will continue to iterate text attachments in wire order. Ordinary final text remains visible. Query-output artifacts identified by statement metadata remain excluded because they are execution output rather than authored final narrative. An explicit visualization placeholder remains the only attachment metadata that promotes a query-backed artifact into the answer body.

**Alternative: keep all text attachments, including query-output Markdown.** Rejected because it would still display tables that Genie did not include in its final response and could duplicate activity details.

### D2. Remove the unplaced-query fallback pass

The composer will no longer append query descriptions, `[data:...]` markers, or visualization markers merely because a query has a statement identifier. Query-to-statement and visualization-to-query maps remain only for resolving explicit visualization placeholders.

**Alternative: append only small or single-row results.** Rejected because row shape is not an explicit presentation decision from Genie and would preserve the behavioral mismatch.

**Alternative: add a configuration switch.** Rejected because automatic insertion is the bug, direct Genie should have one predictable composition contract, and consumers should not need to opt into native parity.

### D3. Preserve existing visualization mode selection

When an explicit placement resolves successfully, AppKit mode will emit the existing native visualization marker and image mode will emit the existing encoded image marker. If resolution fails, the placement is omitted without converting it to a table.

**Alternative: fall back to a data table when visualization resolution fails.** Rejected because it invents visible content and recreates the same forced-table behavior through an error path.

### D4. Validate at the composer and projection boundaries

Focused tests will update `genieAnswerText()` expectations for narrative-only and multi-query messages, retain explicit visualization ordering coverage for both modes, and cover unresolved placements. Projection tests will verify that live completion and `genieMessageToUiMessages()` history use the same composed text. Existing activity tests will confirm query details remain present outside the answer body.

No `@dbx-tools/ui-mastra` renderer change is expected; its existing marker behavior remains the downstream contract.

## Risks / Trade-offs

- **Consumers may rely on automatically visible tables** → Call out the presentation correction in release notes and keep query activity intact; consumers that truly require a table should request or author explicit visible output rather than depend on implicit insertion.
- **Agent Mode metadata may evolve** → Keep unknown metadata non-fatal and add fixtures for the currently observed explicit visualization and query-output shapes.
- **A malformed explicit placement may leave less visible content** → Preserve surrounding narrative and do not fabricate fallback data; activity details remain available for diagnosis.
- **History could drift from live streaming if a second composer is introduced later** → Keep both paths calling the same exported composition function and cover them in one regression fixture.

## Migration Plan

1. Update the answer composer and focused tests in `@dbx-tools/appkit-mastra`.
2. Run the package test/build lanes and relevant shared Genie/UI tests.
3. Release the corrected dbx-tools version with a note that unplaced query tables are no longer appended in direct Genie mode.
4. Upgrade consuming applications through their normal exact-version process and verify representative narrative-only and explicitly visualized turns.

Rollback is a package-version rollback; the change requires no data, route, configuration, or storage migration.
