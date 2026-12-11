---
id: doc-345
title: OpenCode AI Decide - sources/session-context.md
type: other
created_date: '2026-12-11T22:57:35Z'
updated_date: '2026-12-11T22:57:35Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/session-context.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `2ab1096abcc2bce85ecb36908b3b452e58a5da9ae609b41ac7cdf7cd44a5bea8`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# session-context

- Publisher: OpenCode / Anomaly
- Type: primary upstream source
- Source: https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/core/src/session/context.ts
- Captured original: [raw/session-context.ts](raw/session-context.ts)
- Published version: v2.4.5; commit `891bb1ba27226896e237752663fa4d9e5067ed1d`
- Accessed: 2026-12-11
- Independence group: OpenCode implementation (not independent of its SDK/docs)
- Credibility: 5/5 — executable owning implementation.
- Recency: 5/5 — pinned to the installed release.
- Relevance: 5/5 — directly constrains this integration.

## Finding
Tool snapshot selection precedes asynchronous model resolution; lowering and actual request construction follow resolution.

## Boundaries
Source establishes implementation intent for this release, not all runtime behavior or Databricks acceptance. Consult [compatibility](../compatibility.md), [evidence matrix](../evidence-matrix.md) and [live measurements](live-measurements.md). Recheck on any OpenCode upgrade.
````

