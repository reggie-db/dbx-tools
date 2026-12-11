---
id: doc-312
title: OpenCode AI Decide - sources/opencode-providers.md
type: other
created_date: '2026-12-11T22:56:49Z'
updated_date: '2026-12-11T22:56:49Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/opencode-providers.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `8f4b1ce2b628c95fe155fc00a65e0392667ba58e57e5f61fe5dee7f324bfafc2`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# opencode-providers

- Publisher: OpenCode / Anomaly
- Type: primary upstream source
- Source: https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/services/site/src/docs/content/providers.mdx
- Captured original: [raw/opencode-providers.mdx](raw/opencode-providers.mdx)
- Published version: v2.4.5; commit `891bb1ba27226896e237752663fa4d9e5067ed1d`
- Accessed: 2026-12-11
- Independence group: OpenCode implementation (not independent of its SDK/docs)
- Credibility: 5/5 — executable owning implementation.
- Recency: 5/5 — pinned to the installed release.
- Relevance: 5/5 — directly constrains this integration.

## Finding
The shipped OpenAI-compatible Responses driver is the native transport extension point.

## Boundaries
Source establishes implementation intent for this release, not all runtime behavior or Databricks acceptance. Consult [compatibility](../compatibility.md), [evidence matrix](../evidence-matrix.md) and [live measurements](live-measurements.md). Recheck on any OpenCode upgrade.
````

