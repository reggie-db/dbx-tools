---
id: TASK-115.2
title: Give AI Decide the content of referenced tasks and issues
status: Backlog
assignee: []
created_date: '2026-12-15T17:49:42Z'
labels:
  - ai-decide
  - opencode
dependencies: []
references:
  - packages/js/node/opencode-ai-decide/src/messages.ts
parent_task_id: TASK-115
priority: high
type: enhancement
ordinal: 56000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Requests such as "take a crack at TASK-2 in backlog" contain no scope, so the router cannot apply the catalog group guidance and tends toward cheap models. The referenced content is usually cheap to read locally: Backlog.md tasks live in the working tree.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 When the current user request references a Backlog.md task ID that exists in the session working tree, the routing projection includes its title, status, description excerpt and acceptance-criteria count
- [ ] #2 Added content is bounded, is marked as referenced data rather than user instruction, and is compacted before candidate metadata within the 32 KiB budget
- [ ] #3 Missing tasks, unreadable files and requests without references route exactly as today with no added latency beyond a local file lookup
- [ ] #4 Tests cover found, missing and oversized referenced tasks
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
