---
id: doc-354
title: OpenCode AI Decide - sources/tool-model-policy.md
type: other
created_date: '2026-12-11T22:57:45Z'
updated_date: '2026-12-11T22:57:45Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/tool-model-policy.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `3ce549a09200224b0c499ea063c5594ac09c6c9f1635813fe9c6436c33ab73e5`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# tool-model-policy

- Publisher: OpenCode / Anomaly
- Type: primary upstream source
- Source: https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/core/src/tool/model-policy.ts
- Captured original: [raw/tool-model-policy.ts](raw/tool-model-policy.ts)
- Published version: v2.4.5; commit `891bb1ba27226896e237752663fa4d9e5067ed1d`
- Accessed: 2026-12-11
- Independence group: OpenCode implementation (not independent of its SDK/docs)
- Credibility: 5/5 — executable owning implementation.
- Recency: 5/5 — pinned to the installed release.
- Relevance: 5/5 — directly constrains this integration.

## Finding
GPT-5+ model-ID matching chooses patch; generic virtual IDs keep edit/write policy.

## Boundaries
Source establishes implementation intent for this release, not all runtime behavior or Databricks acceptance. Consult [compatibility](../compatibility.md), [evidence matrix](../evidence-matrix.md) and [live measurements](live-measurements.md). Recheck on any OpenCode upgrade.
````

