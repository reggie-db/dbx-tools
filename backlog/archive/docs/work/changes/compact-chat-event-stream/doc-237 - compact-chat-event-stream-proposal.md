---
id: doc-237
title: compact-chat-event-stream - proposal
type: other
created_date: '2026-12-11T22:45:56Z'
updated_date: '2026-12-11T22:59:05Z'
---
# Proposal

## Why

The chat's tool events and native reasoning currently use separate presentation paths, which adds vertical space and makes one turn harder to scan. The self-contained [event mockup](../../../../../docs/work/changes/compact-chat-event-stream/event-mockup.html) demonstrates a denser, ordered stream; the production change needs an explicit contract for its lifecycle, accessibility, formatter reuse, and ownership rather than a literal HTML port.

## What Changes

- Present preparation, model selection, tools, Thinking, and native Reasoning in one ordered, recursive event stream. Active thought rows open while content streams; completed rows collapse by default. Keep pre-tool ordinary text classified as progress, not reasoning.
- **BREAKING**: Remove the `separate` activity presentation option and its “Separate thoughts” preference; retain compact and expanded density choices with the same event order.
- Add compact, accessible root expand/collapse, row-specific running indicators and elapsed time where trustworthy, independent parallel pulses, meaningful empty request/response treatment, and stable live/history behavior.
- Give known Mastra built-in tools structured before/after labels where their native results support them, without reinterpreting arbitrary tools or hiding errors. Present Genie progress as a nested instance of the same stream without repeating thought, query, result, or final snapshot.
- Reuse existing SQL formatting/highlighting, Markdown, recursive JSON, interactive table, bounded activity, approval, and completed-answer action components. Audit row creation, styles, state handling, and disclosures for duplicate owners; remove superseded presentation logic rather than building a parallel renderer.
- Update the currently conflicting repository guidance and package documentation when implementation begins: the present rule places native reasoning in one separate, default-collapsed block, while this proposed behavior places it inline and expands it only while streaming by default. Existing explicit disclosure settings must remain meaningful.

## Capabilities

### New Capabilities

- `chat-event-stream`: Ordered, generic assistant event presentation, built-in semantic adapters, disclosure and timing behavior, and preservation of native content renderers.

### Modified Capabilities

None. Direct Genie final-answer composition and diagnostic navigation remain unchanged; this change affects the activity stream and tool execution details, not the answer or authorization contracts.

## Impact

- Shared `@dbx-tools/ui` activity components and styles; `@dbx-tools/ui-mastra` activity mapping, tool details, Markdown/SQL/data-grid composition, approval spacing, selected-model presentation, and tests.
- `@dbx-tools/shared-mastra` and `@dbx-tools/appkit-mastra` only if a verified missing native event field requires producer-owned, persisted metadata. No new tool execution engine, browser replay collector, dependency, server, or deployment is proposed.
- The default presentation changes for live native reasoning. The implementation must revise `AGENTS.md`, the UI package README, and tests in the same change.
