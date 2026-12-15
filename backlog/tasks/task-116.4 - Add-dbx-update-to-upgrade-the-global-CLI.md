---
id: TASK-116.4
title: Add dbx update to upgrade the global CLI
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-15T19:01:24Z'
updated_date: '2026-12-15T19:34:07Z'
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
- [x] #1 dbx update installs the latest or a requested @dbx-tools/cli version globally through the configured corporate registry
- [x] #2 dbx update performs no OpenCode work: no install, configuration, capsule build, status probe, reload, or restart
- [x] #3 The dbx opencode launcher continues to self-initialize its pinned version, capsule, and global configuration on every launch, with unchanged argument passthrough
- [x] #4 Options are owned by a Zod schema and the generated CLI reference is updated
- [x] #5 Tests cover version selection, registry enforcement, install failure, and unchanged launcher self-initialization
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Keep dbx update to a global library install through the configured corporate registry, with no OpenCode coupling or runtime import. Leave the dbx opencode launcher as the single owner of OpenCode wiring, self-initializing on each launch, keeping only the ambient-profile isolation and explicit includeSelectors fixes. Remove the hidden refresh command and any unused refresh export. Cover version selection, registry enforcement, install failure, and unchanged launcher behavior.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Design correction from the user: update installs libraries only; OpenCode wiring belongs to the opencode command. Verified in the OpenCode log that Paseo server run c96a6ba3 emitted config.updated at 18:40:48 and loaded new capsule plugins at 18:40:51 with no explicit reload, so service-status probing and opencode reload are redundant. The launcher already refreshes on each dbx opencode launch, which covers new Paseo agents; dbx opencode init covers refreshing a long-running server immediately.

Second design correction from the user: no dbx opencode init. The launcher already self-initializes on every launch and Paseo starts each agent through dbx opencode, so a separate refresh command is redundant. Scope is now a library install plus the two launcher fixes (ambient profile isolation, preserving explicit includeSelectors:false).

Final: dbx update runs only bun add --global --registry <corporate> @dbx-tools/cli@<version> (default latest, UPDATE_VERSION env, version/dist-tag validated by the owning Zod schema) and prints one line. No OpenCode import or work. Registry enforcement has one owner, projectUtils.requireCorporateNpmRegistry in @dbx-tools/core, shared by update and the launcher; it rejects missing, malformed, non-HTTP(S) and registry.npmjs.org (including trailing-dot) values. The dbx opencode launcher and its argument passthrough are unchanged apart from ambient-profile isolation and preserving explicit includeSelectors:false. Verified: 34 focused tests across update, opencode CLI passthrough, root, registry, config, runtime and options; typechecks for core, opencode and cli; lint, format, docs:link-check, docs:check-source, generated CLI reference and PythonMonkey fingerprints. Smoke tests were not run. No global install was performed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added dbx update as a library-only global CLI install through the configured corporate registry, with registry policy consolidated in core. OpenCode wiring remains solely in the self-initializing dbx opencode launcher; no init command or reload logic was added, because running servers reload on config changes.
<!-- SECTION:FINAL_SUMMARY:END -->
