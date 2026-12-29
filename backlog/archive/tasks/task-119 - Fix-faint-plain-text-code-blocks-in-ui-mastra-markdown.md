---
id: TASK-119
title: Fix faint plain-text code blocks in ui-mastra markdown
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-16T21:05:28Z'
updated_date: '2026-12-29T00:58:29Z'
labels:
  - frontend
dependencies: []
references:
  - packages/js/ui/mastra/src/react/markdown.tsx
  - packages/js/ui/mastra/src/styles.css
priority: high
type: bug
ordinal: 68000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Plain-text fenced code blocks (for example the `text` block under 'Paste into Genie Code' in the Lakespan chat) render as very light grey on a near-white card, while the line numbers stay dark. AssistantMarkdown and ToolMarkdown in @dbx-tools/ui-mastra (src/react/markdown.tsx) use Tailwind Typography `prose`, which colours every <pre> with --tw-prose-pre-code (#e5e7eb, designed for a dark <pre> background). MARKDOWN_THEME_CLASSES overrides prose-code but not prose-pre. Streamdown's <pre> background is transparent, and languages the shiki plugin does not support (such as `text`) fall back to plain tokens with --sdm-c: inherit, so the text inherits the light grey. Found in Lakespan (@dbx-tools/ui-mastra 0.11.83); Lakespan has no code-block styling of its own, so the fix belongs here.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Plain-text and other no-colour fenced code blocks in AssistantMarkdown and ToolMarkdown render with the foreground colour in light and dark themes
- [x] #2 Highlighted blocks (for example SQL, JSON) keep their shiki token colours in both themes
- [x] #3 The fix is a prose-pre override in MARKDOWN_THEME_CLASSES or an equivalent rule in ui-mastra/src/styles.css, with no host-app CSS required
- [x] #4 A test or documented browser check covers a `text` fenced block under the prose wrapper
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Use the shared markdown theme to fix plain fences and verify token colors across themes.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
December 23, 2026 backlog review: still present; there is no prose-pre override in ui-mastra. Corrected the file references.

73a9e27cc: AssistantMarkdown and ToolMarkdown use the shared prose-pre foreground override. UI suite: 320 passed. Chromium checks covered both themes. In live demo /chat with Claude Sonnet 5.5, the text fence 17 * 24 = 408 matched the light foreground oklch(0.141 0.005 285.823); dark pre matched oklch(0.985 0 0) with light plain tokens on dark. SQL retained distinct red and blue syntax tokens in both. No host CSS needed.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Fixed inherited plain code contrast in the shared Markdown theme and verified light and dark text and SQL fences in Chromium.
<!-- SECTION:FINAL_SUMMARY:END -->
