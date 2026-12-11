---
id: TASK-6
title: 2026-12-03-align-direct-genie-result-placement
status: Done
assignee: []
created_date: '2026-12-11T22:46:27Z'
updated_date: '2026-12-11T23:06:35Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/changes/2026-12-03-align-direct-genie-result-placement/doc-120
    -
    Migration-source-metadata-openspec-changes-archive-2026-12-03-align-direct-genie-result-placement.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-align-direct-genie-result-placement/doc-121
    - 2026-12-03-align-direct-genie-result-placement-design.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-align-direct-genie-result-placement/doc-122
    - 2026-12-03-align-direct-genie-result-placement-proposal.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-align-direct-genie-result-placement/specs/direct-genie-presentation/doc-123
    -
    2026-12-03-align-direct-genie-result-placement-specs-direct-genie-presentation-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-03-align-direct-genie-result-placement/doc-124
    - 2026-12-03-align-direct-genie-result-placement-tasks.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source change was already archived. Done preserves that recorded disposition, including any documented deferred or waived acceptance.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 1.1 Update `genieAnswerText()` so query and visualization maps resolve only explicit final-output placements, remove the unplaced-query append pass, and revise its contract JSDoc; verify with `bun test packages/js/node/appkit-mastra/test/genie-chat.test.ts`.
- [x] #2 1.2 Replace automatic-table expectations with regression cases for narrative-only queries, multiple unplaced queries, query-output Markdown artifacts, authored narrative Markdown tables, and unresolved visualization references; verify the focused Genie chat test file passes.
- [x] #3 1.3 Preserve explicit visualization ordering in both AppKit and image modes and verify the existing image/reference tests plus new placement cases pass in `packages/js/node/appkit-mastra/test/genie-chat.test.ts`.
- [x] #4 2.1 Add projection coverage proving a query-backed narrative produces the same marker-free assistant text during completion and through `genieMessageToUiMessages()` history projection; verify the focused appkit-mastra tests pass.
- [x] #5 2.2 Confirm query execution, statement metadata, progress, and reasoning remain in the existing Genie activity/tool parts without entering the answer body; add or update the nearest activity assertion and verify its focused test passes.
- [x] #6 2.3 Retain the failed-empty-message error fallback and verify the existing classified-error test passes alongside the new result-placement cases.
- [x] #7 3.1 Run `bun run --filter '@dbx-tools/appkit-mastra' test` and `bun run --filter '@dbx-tools/appkit-mastra' build`; resolve only failures caused by this change and record any unrelated failures.
- [x] #8 3.2 Run `bun run docs:check-source`, `bun run format:check`, and `git diff --check`; verify public documentation is fresh and the final diff contains only the answer-composition change, its tests, and the OpenSpec artifacts.
- [x] #9 3.3 Update `docs/appkit-mastra.md` and `packages/js/ui/mastra/README.md` to state that direct Genie renders only explicitly placed visualizations and does not append unplaced query tables; verify with `bun run docs:link-check` and the README synchronization check.
<!-- AC:END -->
