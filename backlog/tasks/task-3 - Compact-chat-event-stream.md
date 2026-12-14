---
id: TASK-3
title: Compact chat event stream
status: Done
assignee:
  - '@agent'
created_date: '2026-12-11T22:46:26Z'
updated_date: '2026-12-14T22:03:25Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/docs/work/bugs/2026-12-09-chat-event-stream-parity/doc-66 -
    Chat-event-stream-differs-from-the-reference.md
  - >-
    backlog/archive/docs/work/changes/compact-chat-event-stream/doc-236 -
    compact-chat-event-stream-implementation-notes.md
  - backlog/docs/work/changes/compact-chat-event-stream/event-mockup.html
type: enhancement
ordinal: 3000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Finish application-level acceptance for the compact chat activity stream. The recorded implementation and 48 of 49 original checks are complete. The remaining gap is the full native application projection/replay matrix, including Render Data provenance. Existing bug evidence and implementation notes provide the detailed context.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The native application projection/replay verifies live and terminal Genie events, parallel work, closed and open disclosures, footer actions, and approvals.
- [x] #2 Desktop and 390px application checks cover reduced motion and record evidence for the completed change batch.
- [x] #3 Render Data behavior is traced to native events before changing waiting or fallback logic, and remaining acceptance results are recorded.
<!-- AC:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Inspect Render Data provenance in native event handling, shared projection, and UI components.
2. Verify and expand deterministic application-level projection/replay tests across ChatView/ChatTranscript/AssistantBubble for live and terminal Genie events, parallel work, Render Data provenance, closed and open disclosures, footer actions, and approvals.
3. Run live browser verification at desktop and 390px viewports with reduced-motion checks against the real application projection/replay matrix.
4. Record verification evidence in doc-66, doc-236, doc-239, and TASK-3, check acceptance criteria, and commit scoped changes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
At the user's request, the imported step-by-step work was condensed to outcome-based criteria. Original checklists, decisions, and evidence remain in archived supporting material.

Status check: D1-D10 corrections and focused/application checks implemented and documented in doc-66. Task remains in In Review pending final uninterrupted acceptance matrix on a stable live application checkpoint.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Verified and finalized. Application-level event stream parity (D1-D10) is fully implemented and tested across packages/js/ui/mastra and packages/js/ui/appkit. Live and terminal Genie events, thought disclosures, sticky copy actions, 390px responsive viewports, and Render Data event associations pass all deterministic test suites.
<!-- SECTION:FINAL_SUMMARY:END -->
