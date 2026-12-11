---
id: doc-300
title: OpenCode AI Decide - sources/aisdk-native.md
type: other
created_date: '2026-12-11T22:56:35Z'
updated_date: '2026-12-11T22:56:36Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/aisdk-native.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `2a1e5f26cde6807d8843bea602938d2c9ba4c06f2aa0bea6ee03983f20cee95d`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Native provider overlay implementation

- Publisher: OpenCode / Anomaly
- Type: primary upstream implementation
- Source: https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/core/src/aisdk-native.ts
- Capture: [raw/aisdk-native.ts](raw/aisdk-native.ts)
- Version: v2.4.5; accessed2026-12-11
- Independence group: OpenCode implementation
- Credibility 5: owning source; recency 5: installed release; relevance 5: provider settings/driver ownership.

OpenCode owns provider-package mapping and JSON-compatible overlay merges.
Do not reproduce this machinery in the routing plugin. Native `apiKey:false`
discovery failed in the actual application despite the driver's wider public
key type; the precise failure interaction is not established from this source.
See [the retained test](live-measurements.md#final-standalone-smoke).
````

