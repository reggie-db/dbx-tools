---
id: TASK-48
title: Promote Mastra chat turns as MLflow root traces with input and output
status: Done
assignee: []
created_date: '2026-12-11T22:46:48Z'
updated_date: '2026-12-11T22:55:42Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/documents/enhancements/doc-30 -
    Promote-Mastra-chat-turns-as-MLflow-root-traces-with-input-and-output.md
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
- [x] #1 A local incoming-`traceparent` test with `OTEL_PROPAGATORS=none` exports exactly one span whose parent is null.
- [x] #2 The local root span contains non-empty `mlflow.spanInputs` and `mlflow.spanOutputs`.
- [x] #3 Text-only turns display raw prompt and answer text while retaining the full serialized request and response.
- [x] #4 Local roots identify OBO versus service-principal execution and whether Genie emitted a tool or progress event.
- [x] #5 Local agent, model, tool, memory, and processor spans share the root trace ID.
- [x] #6 Local downstream injection emits no `traceparent` when propagation is disabled.
- [x] #7 Local W3C extraction, parentage, and injection continue to work when propagation is enabled.
- [x] #8 Applications no longer need to call `propagation.disable()` themselves.
<!-- AC:END -->
