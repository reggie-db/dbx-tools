---
id: doc-124
title: 2026-12-03-align-direct-genie-result-placement - tasks
type: other
created_date: '2026-12-11T22:44:33Z'
updated_date: '2026-12-11T23:06:23Z'
---
> Imported supporting material for [TASK-6](../../../../tasks/task-6%20-%202026-12-03-align-direct-genie-result-placement.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

## 1. Direct Genie answer composition

- [x] 1.1 Update `genieAnswerText()` so query and visualization maps resolve only explicit final-output placements, remove the unplaced-query append pass, and revise its contract JSDoc; verify with `bun test packages/js/node/appkit-mastra/test/genie-chat.test.ts`.
- [x] 1.2 Replace automatic-table expectations with regression cases for narrative-only queries, multiple unplaced queries, query-output Markdown artifacts, authored narrative Markdown tables, and unresolved visualization references; verify the focused Genie chat test file passes.
- [x] 1.3 Preserve explicit visualization ordering in both AppKit and image modes and verify the existing image/reference tests plus new placement cases pass in `packages/js/node/appkit-mastra/test/genie-chat.test.ts`.

## 2. Live, history, and activity parity

- [x] 2.1 Add projection coverage proving a query-backed narrative produces the same marker-free assistant text during completion and through `genieMessageToUiMessages()` history projection; verify the focused appkit-mastra tests pass.
- [x] 2.2 Confirm query execution, statement metadata, progress, and reasoning remain in the existing Genie activity/tool parts without entering the answer body; add or update the nearest activity assertion and verify its focused test passes.
- [x] 2.3 Retain the failed-empty-message error fallback and verify the existing classified-error test passes alongside the new result-placement cases.

## 3. Package validation and release readiness

- [x] 3.1 Run `bun run --filter '@dbx-tools/appkit-mastra' test` and `bun run --filter '@dbx-tools/appkit-mastra' build`; resolve only failures caused by this change and record any unrelated failures.
- [x] 3.2 Run `bun run docs:check-source`, `bun run format:check`, and `git diff --check`; verify public documentation is fresh and the final diff contains only the answer-composition change, its tests, and the OpenSpec artifacts.
- [x] 3.3 Update `docs/appkit-mastra.md` and `packages/js/ui/mastra/README.md` to state that direct Genie renders only explicitly placed visualizations and does not append unplaced query tables; verify with `bun run docs:link-check` and the README synchronization check.

## Workflow follow-up

- Release the corrected dbx-tools version after review, with release notes calling out the direct Genie presentation correction.
- Upgrade and validate direct Genie consumers, including RaceTrac Store Intelligence, through their normal release workflows.
- Archive the OpenSpec change after implementation and review requirements are satisfied.
