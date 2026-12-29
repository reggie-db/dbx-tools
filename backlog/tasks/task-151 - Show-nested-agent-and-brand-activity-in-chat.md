---
id: TASK-151
title: Show nested agent and brand activity in chat
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-29T18:51:10Z'
labels: []
dependencies: []
ordinal: 18000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Long deck builds look idle behind a single tool call. Brand progress is buried in a separate log and empty fields obscure useful detail.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Show actual delegated work under its parent across live and durable streams without duplicate rows.
- [ ] #2 Show ordered brand stages under the generation call and keep existing Genie behavior.
- [ ] #3 Follow the newest streaming detail only while pinned and hide empty formatted fields without changing raw JSON.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Verify native Mastra forwarding with a scripted child. Reuse the existing progress writer and recursive Activity, check Paseo following behavior, and verify formatted and raw views in Chromium.
<!-- SECTION:PLAN:END -->
