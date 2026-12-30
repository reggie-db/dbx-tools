---
id: TASK-155.8
title: Remove OpenCode packages, CLI command and dead model code
status: Done
assignee:
  - '@claude'
created_date: '2026-12-30T11:42:09Z'
updated_date: '2026-12-30T12:50:13Z'
labels: []
dependencies: []
parent_task_id: TASK-155
type: cleanup
ordinal: 30000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
OpenCode routing moves into the gateway, so its packages, CLI wiring, catalog dependencies and OpenCode-only model code are obsolete.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The three OpenCode packages, dbx opencode and @opencode catalog entries are gone and synthesis, install and lockfile checks pass
- [x] #2 AGENTS.md, CLI, gateway and model docs describe the gateway as the routing owner
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Removed the three OpenCode packages, dbx opencode, @opencode catalog entries and OpenCode-only model code; synthesis, install, frozen install and lockfile checks pass; AGENTS.md and READMEs updated and the CLI reference regenerated.
<!-- SECTION:FINAL_SUMMARY:END -->
