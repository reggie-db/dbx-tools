---
id: TASK-140
title: Show why a chat tool call failed
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-29T03:55:34Z'
updated_date: '2026-12-29T04:52:46Z'
labels: []
dependencies: []
priority: medium
type: bug
ordinal: 7000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
In the deployed demo turn 750f5d42 on December 28, 2026, four tool calls failed with only "The response could not be completed.": two slides_deck_update_slide calls, one slides_deck_render and one slides_deck_build. Production hides native error details, so neither the user nor the model learned what to fix. The render failure is the missing browser (TASK-139); the others are not diagnosed.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The cause of each of the three non-render failures is identified
- [x] #2 A failed tool call tells the model something it can act on without exposing credentials or internal detail
- [x] #3 The server log records the full error with the tool call id
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Causes, read from the demo_otel_spans trace 2a26ccec48804515380afe69758b04dc: (1) slides_deck_update_slide: "slide.set cannot write the slide root", an invalid model request; (2) slides_deck_render: no Chromium (TASK-139); (3) slides_deck_update_slide: no block "sample-note" on slide "type-and-voice", an invalid model request; (4) slides_deck_build: the direct slides server rejects `quality` for HTML builds although the tool schema offers it. The original description was wrong about the model: later processor spans in the trace contain the native error text, and the model changed its next request after each failure. The server already logged each one as "tool execution failed" with the tool name, call id and error (demo_otel_logs). Only the user-facing text was misleading. No documentation describes this text, so none changed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
A failed tool call in production now says that the step failed and the assistant received the details, instead of claiming the response could not be completed. Failures of the whole turn keep the old text, and development keeps full details. Covered in tool-input.test.ts; full test and compile pass. Not fixed here: dbx-slides advertises `quality` on deck_build but rejects it for HTML.
<!-- SECTION:FINAL_SUMMARY:END -->
