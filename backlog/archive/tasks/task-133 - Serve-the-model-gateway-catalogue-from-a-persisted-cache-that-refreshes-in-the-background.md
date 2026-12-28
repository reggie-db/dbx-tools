---
id: TASK-133
title: >-
  Serve the model gateway catalogue from a persisted cache that refreshes in the
  background
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-28T18:42:03Z'
updated_date: '2026-12-28T19:18:47Z'
labels:
  - model-gateway
  - cache
dependencies: []
priority: high
type: performance
ordinal: 81000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The gateway keeps its model list for one minute. The next request then waits for every workspace to be listed again, and the dogfood Unity Gateway listing takes 10 to 19 seconds. A listing that exceeds the 15 second limit is not cached, so following requests wait again. Chat requests resolve models through the same list and can wait too.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A request after the refresh interval returns the current model list without waiting for upstream listings
- [x] #2 The list refreshes on a schedule while the gateway is in use and stops when it is idle
- [x] #3 A restarted standalone gateway serves the saved list on the first request and refreshes it in the background
- [x] #4 A failed refresh keeps the previous list
- [x] #5 Embedded AppKit gateways do not share or persist one user inventory for another user
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add project disk persistence to the existing loading cache and keep the real write time of restored values. 2. Cache merged endpoint summaries and profile membership in DatabricksModelRegistry for explicit clients. 3. Persist only for the standalone CLI, keyed by its profiles. 4. Return stale Unity Gateway inventories while refreshing. 5. Test with fake clocks and measure a live gateway on another port.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Unit tests cover serving during a reload, keeping a failed profile's models, restart from disk and separate identities. Execution-context registries keep the previous uncached path. Live service on port 4000 rebuilt from main: first request after a restart 0.08s, after five minutes 0.08s, previously 9 to 17s. A first start without a saved list still waits for the workspaces, 16.8s measured. One unit test failed once in a full run and was not identified; eight later full unit runs passed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
The gateway serves its current model list while a scheduled background refresh runs, keeps the models of an inventory that fails to reload, and saves the list on disk for the standalone CLI. LoadingCache accepts an existing persistent cache and restores the original age of its values. Not released yet; the local service runs a build from main.
<!-- SECTION:FINAL_SUMMARY:END -->
