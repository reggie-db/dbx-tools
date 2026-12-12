---
id: TASK-89.3
title: Complete native OpenCode context portability and routing observability
status: Done
assignee: []
created_date: '2026-12-11T22:58:22Z'
updated_date: '2026-12-12T08:04:15Z'
labels:
  - backend
  - infrastructure
dependencies:
  - TASK-89.2
references:
  - packages/js/node/model/src/selection.ts
  - packages/js/node/model/src/metadata.ts
  - packages/js/node/appkit-model-gateway/src/ai-decide.ts
  - packages/js/cli/dbx-tools/src/cli.ts
  - packages/js/cli/dbx-tools/src/genie-code/install.ts
  - packages/js/node/core/src/bin.ts
documentation:
  - >-
    backlog/docs/research/opencode-ai-decide/doc-385 -
    DBX-Code-and-shared-AI-Decide-current-handoff.md
  - >-
    backlog/decisions/decision-1 -
    Share-AI-Decide-routing-and-ship-a-lazy-native-OpenCode-capability.md
  - >-
    backlog/docs/research/opencode-ai-decide/doc-386 -
    OpenCode-AI-Decide-selector-modes-and-task-examples.md
parent_task_id: TASK-89
priority: high
type: feature
ordinal: 20000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The preserved probes establish basic text/stream/tools, simple cross-family replay, native summary recall and one independent child, but do not cover the full production matrix. Finish native lifecycle/context/tool safety and observable routing without reimplementing OpenCode history/compaction or initiating new harness/quality/spend comparisons. Preserve the negative auth, unavailable-model, cheap-summary and warming observations as regression inputs.

The public OpenCode AI Decide selectors are Auto (AI Decide), Prophet (Maximum), Elite (Advanced), Jackal (Fast), and Grunt (Economy). The linked selector specification owns the exact requested display text, task examples and model/effort/route semantics; it supersedes prototype selector names.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Cross-family continuation in both directions preserves visible history and completed call/result identity without replaying completed tools, discarding stored original history or fabricating reasoning proofs.
- [ ] #2 Separate destination input/output/context limits and native serialized-request preflight/summary compaction prevent unsafe downsizing; visible-text estimates are identified as heuristics and do not block necessary compaction.
- [ ] #3 Native portable summary auto-compaction, pruning, retention and reserve configuration work with documented summarizer selection and preserve explicit engineering state through tested switch/resume paths; unsupported background/repeated cases remain explicit.
- [ ] #4 Native cache metrics distinguish unavailable values from zero and cost estimates from bills; prompt prefixes remain stable where the public API permits, and warming stays disabled unless separately requested.
- [ ] #5 Independent native child routing/context/compaction and parent continuation are verified, with explicit child models honored and concurrent/MCP coverage recorded.
- [ ] #6 Streaming tool argument assembly, parallel tools where supported, tool result association, structured output, reasoning variants, images and cancellation are verified or documented as unsupported for each enabled model capability.
- [ ] #7 Fallback reuses established native/shared retry and cooldown owners, respects rate limits/cancellation, does not fan authentication errors across models, and never retries a partially completed side-effecting operation unsafely.
- [ ] #8 Metadata telemetry exposes requested selector and objective, effective supported reasoning effort and route, requested/resolved/previous model, switches, returned confidence/rationale, router/preparation latency, first-token versus first-byte timing, native inference totals, usage/cache/context/compaction/child events and errors without inventing missing metrics or revealing hidden chain-of-thought.
- [ ] #9 Credentials are excluded from logs; full-content tracing is explicit opt-in with private file permissions and documented sensitivity, and diagnostics are not injected into model conversation history.
- [ ] #10 Routing details are expandable through a supported native surface where available; otherwise a documented structured-file fallback exposes the same data without a custom chat UI or unsupported hook.
- [ ] #11 Focused deterministic regression tests and bounded native smoke results are recorded; no broad old-versus-new, harness, quality/noninferiority or spend-savings comparison campaign is required.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Closed by explicit user direction on December 12, 2026 after the core AI Decide and dbx code release completed. No additional implementation or verification was performed for this subtask. Its unchecked acceptance criteria remain unverified and are waived for this initiative rather than represented as delivered behavior.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Closed by explicit user direction after v0.11.61 shipped the shared AI Decide selector and native dbx code integration. The additional context-portability and routing-observability matrix described by this subtask was not implemented or verified. The unchecked criteria remain an accurate record of the waived scope.
<!-- SECTION:FINAL_SUMMARY:END -->
