---
id: TASK-90.9
title: Move auth, appkit env, and graphiti launcher logic to their owners
status: Backlog
assignee: []
created_date: '2026-12-12T03:18:02Z'
labels:
  - cli
  - refactor
dependencies:
  - TASK-90.1
references:
  - packages/js/cli/dbx-tools/src/auth/options.ts
  - packages/js/cli/dbx-tools/src/auth/cli.ts
  - packages/js/cli/dbx-tools/src/appkit/env-export.ts
  - packages/js/cli/dbx-tools/src/graphiti/cli.ts
documentation:
  - >-
    backlog/docs/research/cli-launchers/doc-387 -
    CLI-launcher-ownership-audit.md
parent_task_id: TASK-90
priority: low
type: refactor
ordinal: 31000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Three small launchers still carry logic that belongs to their owners. auth: AuthCliOptionsSchema and databricksAuthOptions re-map a flat option set to DatabricksAuthOptions (lock and refresh timeouts into a nested auth object, scope list parsing), clientInfo and tokenJson shape output, and AuthContext.close is a no-op wrapper around every command. appkit env: snapshotEnv, diffEnv, formatEnvExport, and EnvCommandOptionsSchema (about 125 lines) sit in the CLI while autoConfigure is in @dbx-tools/appkit. graphiti: the CLI holds the service data directory and home defaults under ~/.dbx-tools and the Python package extras, which are runtime policy of @dbx-tools/appkit-memory/graphiti. Each is small, so they share one task.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 The flat auth option schema and its conversion to DatabricksAuthOptions, and the client info and token JSON shaping, are owned by @dbx-tools/auth, and the no-op AuthContext wrapper is removed
- [ ] #2 The AppKit env snapshot, diff, format helpers, and EnvCommandOptionsSchema are owned by @dbx-tools/appkit and reused by the CLI env command
- [ ] #3 The graphiti service home, data directory, and Python package extras defaults are owned by @dbx-tools/appkit-memory/graphiti, and the CLI supplies only the bin name and tray icon
- [ ] #4 Existing auth, appkit env, and graphiti CLI tests pass with unchanged assertions, and command help is unchanged
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
