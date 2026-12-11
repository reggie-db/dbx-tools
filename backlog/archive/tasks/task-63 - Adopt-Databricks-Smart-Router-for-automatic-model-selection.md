---
id: TASK-63
title: Adopt Databricks Smart Router for automatic model selection
status: Done
assignee: []
created_date: '2026-12-11T22:46:54Z'
updated_date: '2026-12-11T22:55:49Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/documents/enhancements/doc-45 -
    Adopt-Databricks-Smart-Router-for-automatic-model-selection.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was already archived. Done preserves its recorded historical disposition.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Remove System One transport and automatic tier contracts.
- [x] #2 Add Smart Router schemas, context extraction, transport, and memoized probe.
- [x] #3 Advertise `smart-router` conditionally in OpenAI and Codex model lists.
- [x] #4 Route Responses, Chat Completions, and Anthropic Messages transparently.
- [x] #5 Add Mastra default-selection and model-list integration.
- [x] #6 Add file/stdin CLI selection mode.
- [x] #7 Regenerate derived package barrels, bindings, CLI docs, and site docs.
- [x] #8 Run focused package tests, repository documentation checks, and live `task_v3` verification with an explicit Databricks profile.
<!-- AC:END -->
