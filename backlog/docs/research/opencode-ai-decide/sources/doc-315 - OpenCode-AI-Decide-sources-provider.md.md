---
id: doc-315
title: OpenCode AI Decide - sources/provider.md
type: other
created_date: '2026-12-11T22:56:52Z'
updated_date: '2026-12-11T22:56:52Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/provider.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `7ca68b45cb5cb870d6ed78414f440cf2cd975f2dd4e18402105a9c0af476fd6a`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# provider

- Publisher: OpenCode / Anomaly
- Type: primary upstream source
- Source: https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/core/src/provider.ts
- Captured original: [raw/provider.ts](raw/provider.ts)
- Published version: v2.4.5; commit `891bb1ba27226896e237752663fa4d9e5067ed1d`
- Accessed: 2026-12-11
- Independence group: OpenCode implementation (not independent of its SDK/docs)
- Credibility: 5/5 — executable owning implementation.
- Recency: 5/5 — pinned to the installed release.
- Relevance: 5/5 — directly constrains this integration.

## Finding
Public provider transformation builds on existing provider definitions rather than adding an inference proxy.

## Boundaries
Source establishes implementation intent for this release, not all runtime behavior or Databricks acceptance. Consult [compatibility](../compatibility.md), [evidence matrix](../evidence-matrix.md) and [live measurements](live-measurements.md). Recheck on any OpenCode upgrade.
````

