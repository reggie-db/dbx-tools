---
id: doc-311
title: OpenCode AI Decide - sources/opencode-databricks.md
type: other
created_date: '2026-12-11T22:56:48Z'
updated_date: '2026-12-11T22:56:48Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/opencode-databricks.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `aeb0f6517cc69718e180054af67675df9df695e630bbaaea54a38b311015f928`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# opencode-databricks

- Publisher: OpenCode / Anomaly
- Type: primary upstream source
- Source: https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/core/src/plugin/provider/databricks.ts
- Captured original: [raw/opencode-databricks.ts](raw/opencode-databricks.ts)
- Published version: v2.4.5; commit `891bb1ba27226896e237752663fa4d9e5067ed1d`
- Accessed: 2026-12-11
- Independence group: OpenCode implementation (not independent of its SDK/docs)
- Credibility: 5/5 — executable owning implementation.
- Recency: 5/5 — pinned to the installed release.
- Relevance: 5/5 — directly constrains this integration.

## Finding
OpenCode already ships Databricks authentication/host and native Anthropic compatibility integration; those cache markers are not a Responses guarantee.

## Boundaries
Source establishes implementation intent for this release, not all runtime behavior or Databricks acceptance. Consult [compatibility](../compatibility.md), [evidence matrix](../evidence-matrix.md) and [live measurements](live-measurements.md). Recheck on any OpenCode upgrade.
````

