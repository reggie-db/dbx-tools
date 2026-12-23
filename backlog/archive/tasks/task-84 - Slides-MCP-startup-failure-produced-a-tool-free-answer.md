---
id: TASK-84
title: Slides MCP startup failure produced a tool-free answer
status: Done
assignee: []
created_date: '2026-12-11T22:47:01Z'
updated_date: '2026-12-23T18:06:17Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/work/bugs/doc-68 -
    Slides-MCP-startup-failure-produced-a-tool-free-answer.md
type: bug
ordinal: 12000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was active.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Resolved across v0.11.53 and v0.11.70. Required MCP readiness processor fails durable turns before model execution rather than running tool-free; lazy credential broker uses runAsServicePrincipal; dedicated Lakebase schema dbx_slides isolation is enforced; and the remaining browser same-origin/forwarded-host rejection was resolved and verified in TASK-108.
<!-- SECTION:FINAL_SUMMARY:END -->
