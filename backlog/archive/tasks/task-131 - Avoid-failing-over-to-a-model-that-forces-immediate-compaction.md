---
id: TASK-131
title: Avoid failing over to a model that forces immediate compaction
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-23T18:10:17Z'
updated_date: '2026-12-29T00:57:54Z'
labels:
  - backend
dependencies: []
references:
  - packages/js/node/opencode-ai-decide/src/plugin.ts
priority: medium
type: bug
ordinal: 79000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the December 23, 2026 recovery failure the session held about 786K tokens on Claude Opus 5.6 (1M context, compaction near 850K). Failover picked GPT-6.3 Astra (922K input limit, compaction near 784K), which triggered compaction immediately.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Failover skips, or ranks last, a model whose compaction threshold is below the current session size
- [x] #2 A test covers failover from a large session to a smaller-context candidate
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the host context usage and compaction budget to prefer fitting failover models. Test the reported large session and boundary cases.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
76a4b39f7: verified the 786K-token failover scenario, compaction thresholds and last-resort eligibility in compaction.test.ts and plugin.test.ts. Routing and model rerun: 274 passed, one skipped. README documents the default OpenCode budget; custom buffers are not exposed by 2.4.5.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Failover prefers candidates that can accept the current context without immediate compaction. Regression tests pass; a smaller model is still usable if none fits.
<!-- SECTION:FINAL_SUMMARY:END -->
