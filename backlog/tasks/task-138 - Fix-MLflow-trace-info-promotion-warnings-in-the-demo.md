---
id: TASK-138
title: Fix MLflow trace-info promotion warnings in the demo
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-29T03:34:48Z'
updated_date: '2026-12-29T05:34:49Z'
labels: []
dependencies: []
references:
  - packages/js/node/appkit-mastra/src/mlflow.ts
priority: low
type: bug
ordinal: 5000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The local and deployed demo log "Databricks Apps MLflow trace-info promotion unavailable; verify experiment access and catalog.schema.prefix configuration." at startup and on requests. It was already there before 0.11.103. The cause has not been investigated.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The cause is identified and recorded
- [x] #2 Promotion works in the deployed demo, or the warning appears once with the specific missing setting or permission
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Reproduce startup against the configured experiment, install the missing optional MLflow peer in the demo, and give a single actionable diagnostic across discovery retries. Check the deployed logs after a demo-only deployment.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The deployed manifest omitted @mlflow/core. Both the app and users had CAN_MANAGE on the linked experiment. App-mode discovery against that experiment succeeded locally with the SDK and reproduced the warning with the SDK unavailable. The demo now installs the peer. A forced 403 across both startup and request retries emitted one actionable warning. Full test and compile passed after regenerating Python bindings; 37 focused smoke checks, frozen install, lockfile, version and docs checks passed. Verify live promotion at the next demo deployment.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added the MLflow runtime to the demo and checked it before enabling promotion. Startup and request retries share one warning identifying the missing dependency, permission or trace configuration.
<!-- SECTION:FINAL_SUMMARY:END -->
