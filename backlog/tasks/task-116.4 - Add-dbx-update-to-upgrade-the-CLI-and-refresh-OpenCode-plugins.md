---
id: TASK-116.4
title: Add dbx update to upgrade the CLI and refresh OpenCode plugins
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-15T19:01:24Z'
updated_date: '2026-12-15T19:09:12Z'
labels:
  - opencode
dependencies: []
parent_task_id: TASK-116
priority: high
type: feature
ordinal: 64000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Picking up a dbx-tools release in Paseo currently takes a manual global CLI install, a dbx opencode run to rewrite plugin capsule paths, and an OpenCode reload. Long-running Paseo OpenCode servers keep the old plugins until that happens.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 dbx update installs the latest or a requested @dbx-tools/cli version globally through the configured corporate registry
- [ ] #2 After the install, the updated CLI refreshes the OpenCode plugin configuration and preserves saved profiles and unrelated plugins
- [ ] #3 The command reloads the running OpenCode service, or reports that none is running, without killing processes
- [ ] #4 Options are owned by a Zod schema and the generated CLI reference is updated
- [ ] #5 Tests cover version selection, registry enforcement, install failure and the post-install refresh
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Inspect existing package-manager, CLI argument, config-upsert, capsule and OpenCode reload owners. Add a schema-owned lazy update command that globally installs the requested/latest CLI from the configured registry, then invokes the newly installed owner to refresh capsules/config and reload servers without killing them. Add native CLI boundary tests and regenerate help.
<!-- SECTION:PLAN:END -->
