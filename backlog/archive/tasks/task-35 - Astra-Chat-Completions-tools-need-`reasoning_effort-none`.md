---
id: TASK-35
title: 'Astra Chat Completions tools need `reasoning_effort: none`'
status: Done
assignee: []
created_date: '2026-12-11T22:46:42Z'
updated_date: '2026-12-11T22:55:36Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/documents/enhancements/doc-16 -
    Astra-Chat-Completions-tools-need-`reasoning_effort-none`.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was already archived. Done preserves its recorded historical disposition.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Clone and read `input` when it is a `Request` and `init.body` is absent.
- [x] #2 After rewrite, rebuild the `Request` (drop `content-length`) or pass `{ ...init, body }`.
- [x] #3 Keep the existing Claude / Gemini sanitize path on the rewritten string.
- [x] #4 Detect Astra by endpoint / model id (token `astra` on a `gpt` family name is enough).
- [x] #5 Only when `tools.length > 0`.
- [x] #6 Write `reasoning_effort: "none"` unless the body already has `reasoning_effort`.
- [x] #7 Cover Chat Completions. The shared serving-path interceptor applies the same body sanitizer to `/invocations`.
- [x] #8 `rewriteServingBody` with Astra + tools adds `reasoning_effort: "none"`.
- [x] #9 Claude + tools is unchanged.
- [x] #10 Astra without tools is unchanged.
- [x] #11 Existing `reasoning_effort` on the body is preserved.
- [x] #12 Interceptor test: `fetch(new Request(url, { method: "POST", body }))` with no `init` still rewrites.
<!-- AC:END -->
