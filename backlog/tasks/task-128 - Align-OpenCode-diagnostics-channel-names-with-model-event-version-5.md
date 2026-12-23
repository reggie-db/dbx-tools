---
id: TASK-128
title: Align OpenCode diagnostics channel names with model event version 5
status: Ready
assignee: []
created_date: '2026-12-23T17:38:49Z'
updated_date: '2026-12-23T18:06:15Z'
labels: []
dependencies: []
references:
  - https://github.com/reggie-db/dbx-tools/blob/main/docs/releases/v0.11.97.md
  - packages/js/node/opencode-model-provider/src/_events.ts
priority: medium
type: bug
ordinal: 77000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
0.11.97 moved `MODEL_EVENT_VERSION` to 5 but left the channels named `dbx-tools:opencode:inference:v4` and `dbx-tools:opencode:routing:v4` in `packages/js/node/opencode-model-provider/src/_events.ts` and its README. A subscriber that relies on the channel name receives events it cannot parse.

The Lakebrain companion subscribes to the v4 names. Renaming them before it subscribes to the new names stops its usage data without an error, so coordinate the change with the Lakebrain task for version 5 events.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The channel name and the version of the events it carries cannot diverge
- [ ] #2 The package README documents the published channel names
- [ ] #3 The Lakebrain companion receives events before and after the change
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
December 23, 2026 backlog review: still present. packages/js/node/opencode-model-provider/src/_events.ts names both channels v4 while they carry version 5 events, and the README also describes the payload as v4. Lakebrain is migrating to version 5 events separately. Next step: agree the new names with that work, have Lakebrain subscribe to old and new names, then rename here.
<!-- SECTION:NOTES:END -->
