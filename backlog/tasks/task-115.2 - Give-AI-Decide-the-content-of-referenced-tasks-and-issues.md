---
id: TASK-115.2
title: Give AI Decide the content of referenced tasks and issues
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-15T17:49:42Z'
updated_date: '2026-12-15T18:09:57Z'
labels:
  - ai-decide
  - opencode
dependencies: []
references:
  - packages/js/node/opencode-ai-decide/src/messages.ts
  - packages/js/node/opencode-ai-decide/src/references.ts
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
- [x] #1 When the current user request references a Backlog.md task ID that exists in the session working tree, the routing projection includes its title, status, description excerpt and acceptance-criteria count
- [x] #2 Added content is bounded, is marked as referenced data rather than user instruction, and is compacted before candidate metadata within the 32 KiB budget
- [x] #3 Missing tasks, unreadable files and requests without references route exactly as today with no added latency beyond a local file lookup
- [x] #4 Tests cover found, missing and oversized referenced tasks
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Preserve the landed TASK-114 message projection unchanged. Use YAML and marked to read a bounded local Backlog metadata projection from the session working tree, with no subprocess or remote issue access. Mark it as untrusted referenced data and compact it before candidate metadata. Verify found, missing, unreadable, oversized and symlinked task behavior.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Ownership inspection: Backlog.md 1.57.4 publishes a CLI only, no importable task-reader API. Use installed YAML and Markdown owners for a read-only bounded projection of task frontmatter/Description/Acceptance Criteria; do not copy Backlog state, mutation or resolution policy. No subprocess, network or remote issue lookup in routing.

Verified found-task title/status/description/criteria count, no-reference/latest-user-only behavior, missing/unreadable/ambiguous tasks, bounded oversized input, file read ceiling and symlink rejection. Shared selector tests prove referenced data stays untrusted and is compacted before candidate metadata under 32 KiB. No subprocess/network added. Preserved messages.ts from TASK-114 without edits. Plugin suite: 50 passing; owning source/test typechecks and docs checks pass.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added bounded local referenced-task metadata using the existing YAML and marked parsers. Routing receives at most three local task summaries as untrusted referenced data, with filesystem containment and read limits. TASK-114 compaction message handling is unchanged.
<!-- SECTION:FINAL_SUMMARY:END -->
