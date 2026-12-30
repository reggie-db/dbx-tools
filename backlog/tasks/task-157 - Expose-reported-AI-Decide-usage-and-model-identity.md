---
id: TASK-157
title: Expose reported AI Decide usage and model identity
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-30T13:20:56Z'
labels: []
dependencies: []
type: enhancement
ordinal: 32000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Decision records currently omit AI Decide usage and responding-model metadata, so users cannot distinguish router accounting from the selected answer model. Expose upstream-reported values without inventing token counts or underlying model identity; preserve current affinity settings.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Decision records expose the public decision service identifier separately from upstream-reported model identity and token usage; unreported values remain absent.
- [ ] #2 Inference response headers and decision lookup headers expose matching available metadata, including streaming requests and reused decisions.
- [ ] #3 Regression tests cover native provider propagation, missing or invalid values, zero counts, affinity and fail-open behavior; owning contracts and docs remain current.
- [ ] #4 Focused validation and a fresh-session port 4001 probe pass; all checkout changes are committed and pushed without a package release or deployment.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
