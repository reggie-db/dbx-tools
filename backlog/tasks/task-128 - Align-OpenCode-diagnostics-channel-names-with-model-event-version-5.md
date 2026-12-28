---
id: TASK-128
title: Align OpenCode diagnostics channel names with model event version 5
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-23T17:38:49Z'
updated_date: '2026-12-28T19:00:12Z'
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
- [x] #1 The channel name and the version of the events it carries cannot diverge
- [x] #2 The package README documents the published channel names
- [x] #3 The Lakebrain companion receives events before and after the change
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use shared-model MODEL_EVENT_VERSION for both diagnostics channels and test the observations against the shared schema. Document the published names. Verify both the old and new producers against the Lakebrain companion before switching the local installation. Publish and check the installed plugins and catalog.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
December 23, 2026 backlog review: still present. packages/js/node/opencode-model-provider/src/_events.ts names both channels v4 while they carry version 5 events, and the README also describes the payload as v4. Lakebrain is migrating to version 5 events separately. Next step: agree the new names with that work, have Lakebrain subscribe to old and new names, then rename here.

December 23, 2026: both channel names are now built from MODEL_EVENT_VERSION, so they publish as dbx-tools:opencode:inference:v5 and dbx-tools:opencode:routing:v5. There are no v4 aliases. The README names the v5 channels. Provider suite: 24 passed; lint, types and formatting pass. Criterion 3 waits on Lakebrain TASK-5, which has been asked to subscribe to both names. Do not upgrade the local plugins before that reader is running.

Released in v0.11.100 on December 23, 2026. The Lakebrain agent reports that its branch upgrade-dbx-tools-0.11.97 records events from 0.11.96 on the v4 channels and from 0.11.100 on the v5 channels, with none rejected or dropped, using temporary Ops databases. That reader is not live. Next step for criterion 3: once it is merged and reloaded, upgrade the local plugins and confirm new events in Ops.

Dec 28: Lakebrain main de9b0c6 is live. Ops received OpenCode v4 through event 189953 and v5 from 189954, including both inference and routing. Through id 190036 after id 189883: 70 OpenCode v5 and 46 Gateway v5 events. OpenCode Auto returned OK (usage 190008, terminal HTTP 200 190009); the authenticated gateway returned OK (190021/190022). Ops RPC before and after: listening/live, 0 rejected, 0 local drops, 2 reconnects; no new interruption. CLI, gateway and both OpenCode plugins verified at 0.11.101, catalog 0.6.0. Both profiles and unrelated settings preserved.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Derived both OpenCode channel names from the event schema version and documented them. Provider suite (24 tests), lint, types and formatting passed. The dual reader received live v4 and v5 events across the upgrade with no increase in drops or rejections.
<!-- SECTION:FINAL_SUMMARY:END -->
