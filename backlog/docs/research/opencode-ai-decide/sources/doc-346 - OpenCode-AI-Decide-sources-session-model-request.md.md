---
id: doc-346
title: OpenCode AI Decide - sources/session-model-request.md
type: other
created_date: '2026-12-11T22:57:36Z'
updated_date: '2026-12-11T22:57:37Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/session-model-request.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `f2ede5b44b04a94c2877ee339436f452269f6c2f38dca52b5ad5668ca349da0a`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# session-model-request

- Publisher: OpenCode / Anomaly
- Type: primary upstream source
- Source: https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/core/src/session/model-request.ts
- Captured original: [raw/session-model-request.ts](raw/session-model-request.ts)
- Published version: v2.4.5; commit `891bb1ba27226896e237752663fa4d9e5067ed1d`
- Accessed: 2026-12-11
- Independence group: OpenCode implementation (not independent of its SDK/docs)
- Credibility: 5/5 — executable owning implementation.
- Recency: 5/5 — pinned to the installed release.
- Relevance: 5/5 — directly constrains this integration.

## Finding
Native request construction fits output limits to remaining context and checks modalities.

## Boundaries
Source establishes implementation intent for this release, not all runtime behavior or Databricks acceptance. Consult [compatibility](../compatibility.md), [evidence matrix](../evidence-matrix.md) and [live measurements](live-measurements.md). Recheck on any OpenCode upgrade.
````

