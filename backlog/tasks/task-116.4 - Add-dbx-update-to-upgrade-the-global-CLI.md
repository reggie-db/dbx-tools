---
id: TASK-116.4
title: Add dbx update to upgrade the global CLI
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-15T19:01:24Z'
updated_date: '2026-12-15T19:28:02Z'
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
- [ ] #2 dbx update performs no OpenCode work: no install, configuration, capsule build, status probe, reload, or restart
- [ ] #3 The dbx opencode launcher continues to self-initialize its pinned version, capsule, and global configuration on every launch, with unchanged argument passthrough
- [ ] #4 Options are owned by a Zod schema and the generated CLI reference is updated
- [ ] #5 Tests cover version selection, registry enforcement, install failure, and unchanged launcher self-initialization
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Keep dbx update to a global library install through the configured corporate registry, with no OpenCode coupling or runtime import. Leave the dbx opencode launcher as the single owner of OpenCode wiring, self-initializing on each launch, keeping only the ambient-profile isolation and explicit includeSelectors fixes. Remove the hidden refresh command and any unused refresh export. Cover version selection, registry enforcement, install failure, and unchanged launcher behavior.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Design correction from the user: update installs libraries only; OpenCode wiring belongs to the opencode command. Verified in the OpenCode log that Paseo server run c96a6ba3 emitted config.updated at 18:40:48 and loaded new capsule plugins at 18:40:51 with no explicit reload, so service-status probing and opencode reload are redundant. The launcher already refreshes on each dbx opencode launch, which covers new Paseo agents; dbx opencode init covers refreshing a long-running server immediately.

Second design correction from the user: no dbx opencode init. The launcher already self-initializes on every launch and Paseo starts each agent through dbx opencode, so a separate refresh command is redundant. Scope is now a library install plus the two launcher fixes (ambient profile isolation, preserving explicit includeSelectors:false).
<!-- SECTION:NOTES:END -->
