---
id: doc-308
title: OpenCode AI Decide - sources/model-resolver.md
type: other
created_date: '2026-12-11T22:56:44Z'
updated_date: '2026-12-11T22:56:44Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/model-resolver.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `69c03777cf931e8e55646a97ee8fa75cfedf0f15fc4e31b6de59c89998218680`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# model-resolver

- Publisher: OpenCode / Anomaly
- Type: primary upstream source
- Source: https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/core/src/model-resolver.ts
- Captured original: [raw/model-resolver.ts](raw/model-resolver.ts)
- Published version: v2.4.5; commit `891bb1ba27226896e237752663fa4d9e5067ed1d`
- Accessed: 2026-12-11
- Independence group: OpenCode implementation (not independent of its SDK/docs)
- Credibility: 5/5 — executable owning implementation.
- Recency: 5/5 — pinned to the installed release.
- Relevance: 5/5 — directly constrains this integration.

## Finding
Native model identity, registered inventory and canonical metadata are owned by OpenCode.

## Boundaries
Source establishes implementation intent for this release, not all runtime behavior or Databricks acceptance. Consult [compatibility](../compatibility.md), [evidence matrix](../evidence-matrix.md) and [live measurements](live-measurements.md). Recheck on any OpenCode upgrade.
````

