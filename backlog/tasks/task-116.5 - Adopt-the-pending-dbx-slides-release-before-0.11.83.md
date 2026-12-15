---
id: TASK-116.5
title: Adopt the pending dbx-slides release before 0.11.83
status: Blocked
assignee:
  - '@opencode'
created_date: '2026-12-15T19:01:27Z'
updated_date: '2026-12-15T19:12:37Z'
labels:
  - opencode
dependencies:
  - TASK-116.1
  - TASK-116.2
  - TASK-116.3
  - TASK-116.4
references:
  - packages/js/node/appkit-slides/AGENTS.md
  - projenrc/catalog.ts
parent_task_id: TASK-116
priority: high
type: task
ordinal: 65000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
dbx-slides has unreleased MCP, server, CLI action and skill changes in progress (local main, Dec 15) that dbx-tools should ship with 0.11.83. The release is not ready yet, so this is the final step before releasing.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The new @dbx-tools/slides version is published to the configured registry before adoption
- [ ] #2 The catalog version is updated through Projen and the frozen lockfile and lockfile policy checks pass
- [ ] #3 appkit-slides, shared-slides and ui-slides follow the native contract changes, including MCP tool schema and skill updates, without copying native tables or schemas
- [ ] #4 Focused slides tests and the full release validation pass
- [ ] #5 This is the last change merged before the 0.11.83 release
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
FINAL INTEGRATION GATE ONLY; do not begin dependency adoption until the upstream release is ready. 1. Read the released dbx-slides notes and exact package exports/types; compare native start/close lifecycle, same-origin base path, credential endpoint options, MCP readiness and Skills extension. 2. Change projenrc/catalog.ts to the verified published version; synthesize and install/frozen-check through the configured registry. 3. Adapt only appkit-slides/shared-slides/ui-slides boundaries that actually changed; preserve native targetDeck/revision fields, approval scopes and schema/skill discovery. 4. Run agent/payload-transform/shared-browser/UI-host tests and explicitly run managed/native-guidance smoke checks against the released package. 5. This is the final source checkpoint: complete full release validation, then release and use dbx update to refresh Paseo. No guessed version, dirty-upstream copies, or release before user/upstream readiness.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Waiting on the dbx-slides release; its changes are uncommitted on dbx-slides local main and in the finicky-frog worktree planning agent as of 2026-12-15.

Current pin is @dbx-tools/slides 0.1.1. Confirmed integration uses native StartOptions and SlidesServer, lazy start(), native MCP URL, forwarded instructions, targetDeck approval scope and native skill discovery. Existing gates: appkit-slides agent.test.ts, payload-transform.test.ts, managed.smoke.test.ts, native-guidance.smoke.test.ts; shared/slides browser.test.ts; ui/slides slides-host.test.ts. User explicitly requested slides adoption be last before release.
<!-- SECTION:NOTES:END -->
