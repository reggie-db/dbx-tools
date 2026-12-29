---
id: TASK-153
title: Update lfp-common to 1.2.1 and use the client-only model catalog
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-29T20:41:24Z'
updated_date: '2026-12-29T21:04:20Z'
labels: []
dependencies: []
ordinal: 20000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
lfp-common 1.2.0 fixes the bundling and mixed-backend lock problems this repository worked around in TASK-152, and model catalog 0.7.0 accepts the current pynect and chanx client.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 loqkit and pynect resolve at 1.2.1 and the updated model catalog imports pynect/client
- [x] #2 Remove fs-ext exclusions and rely on Loqkit for Node 25 immediate lock requests, keeping polling for the rolling upgrade
- [x] #3 Bun and Node exclude each other and nonblocking attempts succeed only on a free lock
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Upgrade the shared lfp-common catalog version after publication, validate Node 25 zero-timeout behavior with the upstream fix, then take the follow-on model catalog release and verify WebSocket loading, service compilation and Graphiti bindings.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Installed 1.2.1 from the configured registry before updating to catalog 0.8.1. Frozen install, lockfile policy, version check, TypeScript compile, Python bindings check, PythonMonkey invocation and docs link checks passed. 40 lock/discovery/service/tunnel tests and 96 model/dependency tests passed. Verified Node 25.9 contention, pending and zero-timeout semantics, 1.1.1 polling interoperability, matching local file and WebSocket results, and --help for all four compiled services in a temporary service runtime. The full build passed 126 Python tests but failed on three files identical to the merged main: appkit-mastra/AGENTS.md size, appkit-mastra/src/_tool-presentation.ts:162 curly rule and ui/mastra/test/reconnect.test.ts:60 live-clock policy.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Centralized loqkit and pynect at 1.2.1. Model catalog 0.8.1 uses pynect/client. Removed the fs-ext build exceptions and verified the upstream Node 25 fix. Both lock paths keep flock disabled during the mixed-version rollout. Slides 0.1.9 still pins its own loqkit 1.0.0.
<!-- SECTION:FINAL_SUMMARY:END -->
