---
id: TASK-123
title: Move restartable process supervisor into @dbx-tools/core
status: Done
assignee: []
created_date: '2026-12-21T15:04:30Z'
updated_date: '2026-12-21T15:06:03Z'
labels:
  - core
  - tunnel
  - supervisor
dependencies: []
type: enhancement
ordinal: 72000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The generic restart-loop supervisor lived in @dbx-tools/tunnel although it has no tunnel-specific behavior. dbx-lakebrain's gateway plugin needs the same supervision for the agentgateway binary, with prepare, readiness, observable state and on-demand restart. Moved it to @dbx-tools/core and extended it; @dbx-tools/tunnel and the dbx CLI now import it from core.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 superviseProcessForever, ProcessSupervisor and related types are exported from @dbx-tools/core
- [x] #2 Supervisor supports prepare, readiness probes, lifecycle state callbacks and restart() on top of the existing backoff and liveness behavior
- [x] #3 @dbx-tools/tunnel no longer owns a supervisor and its callers use core
- [x] #4 Existing supervisor tests moved to core plus new tests for prepare, readiness, state and restart
<!-- AC:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved superviseProcessForever from @dbx-tools/tunnel to @dbx-tools/core and added prepare, ready/readyTimeoutMs/readyIntervalMs, onStateChange (starting, running, ready, retrying, stopped) and restart() via RestartableProcessSupervisor. ProcessSupervisor keeps only stop() so existing composite supervisors remain valid. Tunnel portr/frp/clients and the dbx tunnel CLI import from core; tunnel no longer exports supervisor. Barrels and projen test lists regenerated. Validation: tsc for core, tunnel and cli/dbx-tools; 43 smoke tests across core supervisor/dev-service, tunnel frp/portr-install/package-boundary and CLI tunnel-proxy.
<!-- SECTION:FINAL_SUMMARY:END -->
