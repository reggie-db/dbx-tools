---
id: doc-309
title: OpenCode AI Decide - sources/model-snapshot.md
type: other
created_date: '2026-12-11T22:56:45Z'
updated_date: '2026-12-11T22:56:45Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/model-snapshot.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `ecd518a521534059e33135d67746381f06e89c2426f5e714ac210e1fb71a5b25`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Native model discovery snapshot

- Publisher: OpenCode / Anomaly
- Type: primary upstream implementation
- Source: https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/core/src/model.ts
- Capture: [raw/model.ts](raw/model.ts)
- Version: v2.4.5; accessed2026-12-11
- Independence group: OpenCode implementation
- Credibility 5: owning source; recency 5: installed release; relevance 5: native discovery boundary.

`Model.snapshot` merges provider and model settings/body/headers into effective
model records and caches them by provider state. Provider activation alone does
not prove usable runtime authentication or JSON-compatible settings.
[Native auth experiments](live-measurements.md#final-standalone-smoke) are the
authority for the observed bootstrap behavior, not an inference from source.
````

