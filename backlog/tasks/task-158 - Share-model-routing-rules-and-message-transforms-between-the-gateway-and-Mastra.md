---
id: TASK-158
title: >-
  Share model routing rules and message transforms between the gateway and
  Mastra
status: In Progress
assignee:
  - '@claude'
created_date: '2026-12-31T10:11:24Z'
labels: []
dependencies: []
references:
  - TASK-155
  - packages/js/node/model-protocol
  - packages/js/node/appkit-model-gateway
  - packages/js/node/appkit-mastra/src/model.ts
priority: high
type: refactor
ordinal: 34000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Model routing and message conversion rules are spread across the model gateway, model-protocol and the Mastra integration. Each path applies a different subset, so the same request is changed differently depending on how it reaches a model, and several conversions lose content. The rules need one owner used by direct gateway routes, translated gateway routes and Mastra agents.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Translation keeps text, images, tool results, tool errors, stop sequences, output limits and structured output formats wherever the target protocol supports them
- [ ] #2 Each streamed output item keeps one index, and an upstream error is reported as a failure in all three client protocols
- [ ] #3 The gateway and Mastra choose the upstream protocol through one shared function
- [ ] #4 Temperature, thinking, effort, Gemini schema and output limit rules have one owner that covers direct, translated and Mastra requests
- [ ] #5 A table-driven test asserts the final upstream URL and body for each client protocol, route and model family
- [ ] #6 Unread fields and duplicate helpers are removed and every in-repo caller is updated
- [ ] #7 Affected READMEs describe the shared behavior, and lint, format, typecheck, unit tests and build pass
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Write failing decode and encode tests, then fix lost content and stream errors in model-protocol. 2. Add the shared protocol choice, request rules, final-body step and model factory with a table-driven test, and adopt them in the gateway. 3. Adopt them in Mastra. 4. Remove dead fields and duplicate helpers and split gateway.ts. 5. Update READMEs, regenerate and validate.
<!-- SECTION:PLAN:END -->
