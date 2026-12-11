---
id: doc-122
title: 2026-12-03-align-direct-genie-result-placement - proposal
type: other
created_date: '2026-12-11T22:44:32Z'
updated_date: '2026-12-11T22:58:33Z'
---
> Imported supporting material for [TASK-6](../../../../tasks/task-6%20-%202026-12-03-align-direct-genie-result-placement.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

Direct Genie chat currently appends a table or visualization for every query that returns a statement, even when Genie did not place that result in its final answer. This diverges from the native Genie experience and adds large, repetitive tables after answers that were intended to remain narrative-only.

## What Changes

- Make direct Genie answer composition follow the placement expressed by Agent Mode output parts instead of treating every completed query as visible answer content.
- Preserve native visualizations when Genie explicitly places their output marker in the answer.
- Stop appending unplaced query descriptions, tables, and visualizations after the narrative.
- Keep query execution, progress, reasoning, and statement metadata available to the existing activity/tool presentation without promoting them into the answer body.
- Apply the same composition rules to streamed turns and reloaded conversation history.
- Add regression coverage for narrative-only queries, explicitly placed visualizations, multiple query results, failures, and history projection.

## Capabilities

### New Capabilities

- `direct-genie-presentation`: Defines how direct Genie messages select and order narrative text, query results, and native visualizations for chat and history.

### Modified Capabilities

None. `backlog/docs/specs/` has no existing capabilities.

## Impact

- **Runtime owner:** `@dbx-tools/appkit-mastra`, primarily `genieAnswerText()` and the direct Genie stream/history projection in `packages/js/node/appkit-mastra/src/genie-chat.ts`.
- **Shared contracts:** Agent Mode metadata from `@dbx-tools/shared-genie` remains the source of explicit output placement; no route or wire-schema change is expected.
- **UI:** `@dbx-tools/ui-mastra` continues rendering existing markers, but receives fewer automatic data/visualization embeds in direct Genie answers.
- **Consumers:** Databricks Apps using direct Genie mode, including RaceTrac Store Intelligence, will no longer show an automatic table for every query-backed answer.
- **Compatibility:** This is an intentional visible presentation correction. Query execution and inspectable activity remain unchanged.
