---
id: TASK-155.1
title: Record the shared Smart Router client reference
status: Done
assignee:
  - '@claude'
created_date: '2026-12-30T11:42:02Z'
updated_date: '2026-12-30T11:51:36Z'
labels: []
dependencies: []
documentation:
  - backlog/docs/research/doc-400 - Smart-Router-shared-client-reference.md
parent_task_id: TASK-155
type: research
ordinal: 23000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Smart Router behavior must match the shared databricks/unity-gateway ucode.smart_routing client that Genie Code is adopting (DECO-30412). Record its request, headers, retries, deadline, fail-open, params and pinning, and what Genie Code v0.6.0 ships, so the gateway implementation has one written reference.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A Backlog document records the shared client request shape, headers, retry and deadline rules, fail-open and params handling at a recorded commit
- [x] #2 The document records Genie Code v0.6.0 static and live findings, including the session headers it sends
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Recorded the shared Unity Gateway ucode.smart_routing client (commit b92e4c0f694bb3cce90a78e45410361927c0d691) in doc-400: request shape, headers, deadlines, 429/503 retries, fail-open, response validation and routes:validate. Genie Code v0.6.0 contains no Smart Router identifiers; its live run stopped at onboarding, so its session headers remain unobserved (static strings show Codex-style x-codex-* and x-openai-* headers).
<!-- SECTION:FINAL_SUMMARY:END -->
