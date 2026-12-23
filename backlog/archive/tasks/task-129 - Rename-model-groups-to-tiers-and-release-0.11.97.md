---
id: TASK-129
title: Rename model groups to tiers and release 0.11.97
status: Done
assignee: []
created_date: '2026-12-23T17:38:50Z'
updated_date: '2026-12-23T17:39:15Z'
labels: []
dependencies: []
references:
  - https://github.com/reggie-db/dbx-tools/blob/main/docs/releases/v0.11.97.md
priority: high
type: migration
ordinal: 78000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The model catalog renamed model groups to tiers in 0.6.0. dbx-tools used the group name in its CLI, environment variables, gateway header, options, schemas and model events, and had to follow with no aliases.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 No model group names remain in source, generated bindings or current documentation
- [x] #2 The full deterministic suite passes
- [x] #3 0.11.97 is published with every release workflow job successful
- [x] #4 Consumer impact is recorded in the affected repositories
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Validated on 2026-12-23: compile and `bun run test` passed. Release workflow run 51390910987 succeeded.

`dbx` could install a command package twice, because Bun's resolver kept a failed lookup after the same process installed it. `packages/js/cli/dbx-tools/src/_install.ts` now trusts the file system for packages it installed, with a regression test.

Consumers that use the old names, tracked in their own backlogs: dbx-lakebrain, lakespan and racetrac-gismo-demo. No use was found in renewal-engine, raceway-lease-calculator, fe-bar, vision-flow or dbx-tools-assistant. Those are on much older releases, so an upgrade can bring unrelated breaks.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Renamed the CLI option, environment variable, gateway header, options, schemas and event fields to tier, moved model events to version 5, adopted dbx-model-catalog 0.6 and released 0.11.97. Follow-up: the OpenCode diagnostics channels still have v4 in their names.
<!-- SECTION:FINAL_SUMMARY:END -->
