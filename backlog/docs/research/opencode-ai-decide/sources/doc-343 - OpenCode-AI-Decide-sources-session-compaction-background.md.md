---
id: doc-343
title: OpenCode AI Decide - sources/session-compaction-background.md
type: other
created_date: '2026-12-11T22:57:33Z'
updated_date: '2026-12-11T22:57:33Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/session-compaction-background.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `da9cc7768cf33a12cc5e195d19ffe1352b91171a5827999ffb775f61b3e02a5d`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# session-compaction-background

- Publisher: OpenCode / Anomaly
- Type: primary upstream source
- Source: https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/core/src/session/compaction-background.ts
- Captured original: [raw/session-compaction-background.ts](raw/session-compaction-background.ts)
- Published version: v2.4.5; commit `891bb1ba27226896e237752663fa4d9e5067ed1d`
- Accessed: 2026-12-11
- Independence group: OpenCode implementation (not independent of its SDK/docs)
- Credibility: 5/5 — executable owning implementation.
- Recency: 5/5 — pinned to the installed release.
- Relevance: 5/5 — directly constrains this integration.

## Finding
Background precomputation is native; summary fidelity remains a model-quality concern.

## Boundaries
Source establishes implementation intent for this release, not all runtime behavior or Databricks acceptance. Consult [compatibility](../compatibility.md), [evidence matrix](../evidence-matrix.md) and [live measurements](live-measurements.md). Recheck on any OpenCode upgrade.
````

