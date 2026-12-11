---
id: doc-352
title: OpenCode AI Decide - sources/session-runner-to-llm-message.md
type: other
created_date: '2026-12-11T22:57:43Z'
updated_date: '2026-12-11T22:57:43Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/session-runner-to-llm-message.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `5a5c02a6475f24aad8e1c503e31dbdc652ca8bac7386049bbcc15a4814b7b0b1`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# session-runner-to-llm-message

- Publisher: OpenCode / Anomaly
- Type: primary upstream source
- Source: https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/core/src/session/runner/to-llm-message.ts
- Captured original: [raw/session-runner-to-llm-message.ts](raw/session-runner-to-llm-message.ts)
- Published version: v2.4.5; commit `891bb1ba27226896e237752663fa4d9e5067ed1d`
- Accessed: 2026-12-11
- Independence group: OpenCode implementation (not independent of its SDK/docs)
- Credibility: 5/5 — executable owning implementation.
- Recency: 5/5 — pinned to the installed release.
- Relevance: 5/5 — directly constrains this integration.

## Finding
Exact-model metadata guards strip model-specific reasoning/tool proof on model changes while preserving visible history.

## Boundaries
Source establishes implementation intent for this release, not all runtime behavior or Databricks acceptance. Consult [compatibility](../compatibility.md), [evidence matrix](../evidence-matrix.md) and [live measurements](live-measurements.md). Recheck on any OpenCode upgrade.
````

