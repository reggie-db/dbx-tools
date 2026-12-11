---
id: doc-313
title: OpenCode AI Decide - sources/opencode-warming-config.md
type: other
created_date: '2026-12-11T22:56:50Z'
updated_date: '2026-12-11T22:56:50Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/opencode-warming-config.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `315d6f0a63998fbe6b60843f42531e732ce4db78f1c3d82d4e4e90596e15e8e9`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# opencode-warming-config

- Publisher: OpenCode / Anomaly
- Type: primary upstream source
- Source: https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/schema/src/config/warming.ts
- Captured original: [raw/opencode-warming-config.ts](raw/opencode-warming-config.ts)
- Published version: v2.4.5; commit `891bb1ba27226896e237752663fa4d9e5067ed1d`
- Accessed: 2026-12-11
- Independence group: OpenCode implementation (not independent of its SDK/docs)
- Credibility: 5/5 — executable owning implementation.
- Recency: 5/5 — pinned to the installed release.
- Relevance: 5/5 — directly constrains this integration.

## Finding
Warming supports interval/duration strings and can be disabled using false.

## Boundaries
Source establishes implementation intent for this release, not all runtime behavior or Databricks acceptance. Consult [compatibility](../compatibility.md), [evidence matrix](../evidence-matrix.md) and [live measurements](live-measurements.md). Recheck on any OpenCode upgrade.
````

