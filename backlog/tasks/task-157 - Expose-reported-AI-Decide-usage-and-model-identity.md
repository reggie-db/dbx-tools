---
id: TASK-157
title: Expose reported AI Decide usage and model identity
status: Done
assignee:
  - '@codex'
created_date: '2026-12-30T13:20:56Z'
updated_date: '2026-12-30T13:48:24Z'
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
- [x] #1 Decision records expose the public decision service identifier separately from upstream-reported model identity and token usage; unreported values remain absent.
- [x] #2 Inference response headers and decision lookup headers expose matching available metadata, including streaming requests and reused decisions.
- [x] #3 Regression tests cover native provider propagation, missing or invalid values, zero counts, affinity and fail-open behavior; owning contracts and docs remain current.
- [x] #4 Focused validation and a fresh-session port 4001 probe pass; all checkout changes are committed and pushed without a package release or deployment.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Merge optimize-eslint-projen-tsconfig-refs before tests or lint; preserve the OpenCode removal and regenerate conflicted artifacts. Completed and pushed in 8bd0b1739.
2. Extend the shared observation with the public decision service identifier, optional reported decision-model identity and the existing ModelTokenUsage contract. Parse optional upstream model/usage independently so invalid metadata cannot break routing; do not infer identity from SDK defaults.
3. Propagate metadata through the native AI SDK decision result, retained records, affinity and shared inference/lookup response headers. Preserve fail-open and affinity configuration.
4. Add focused regression tests for absent, invalid, partial and zero usage, SDK fallback identity, streaming, reuse and fail-open; regenerate derived exports and bindings and update the gateway guide.
5. Run focused tests and typechecks, full Oxlint, formatting and relevant Projen checks after the merge; verify the unauthenticated loopback gateway on 4001 without touching 4000, then commit and push without release or deployment.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
After merging the lint and Projen branch, 431 focused tests, source compilation, changed-test typecheck, Oxlint, formatting, regenerated Python binding verification, documentation source and link checks, and structural review passed. The fresh-session 4001 probe selected Opus 5.6 and streamed an answer. The Bun-built local login service on 4000 separately verified bearer authentication, an AI Decide stream and matching decision-service headers and lookup JSON. The live decision service did not report its underlying model or token counts; those fields remained absent. Tests cover them when reported.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Decision records and response headers expose the public decision service identifier, the upstream-reported model when available, and reported decision token counts. Affinity reuse retains the originating metadata, and fail-open does not invent service usage. Focused validation and live local checks passed. No package release or remote deployment.
<!-- SECTION:FINAL_SUMMARY:END -->
