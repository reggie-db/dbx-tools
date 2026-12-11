---
id: doc-302
title: OpenCode AI Decide - sources/databricks-ai-decide.md
type: other
created_date: '2026-12-11T22:56:38Z'
updated_date: '2026-12-11T22:56:38Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/databricks-ai-decide.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `3b201d8105286dd5910735882029a3b4ce3b443cb37fe5d6728c0b2a552920bf`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# databricks-ai-decide

- Publisher: Databricks
- Type: primary official documentation
- Source: https://docs.databricks.com/aws/en/sql/language-manual/functions/ai_decide
- Captured original: [raw/databricks-ai-decide.md](raw/databricks-ai-decide.md)
- Publication/update date: not independently recorded in this note
- Accessed: 2026-12-11
- Independence group: Databricks product documentation
- Credibility: 5/5 — owning API documentation.
- Recency: 5/5 — retrieved for this implementation.
- Relevance: 5/5 — direct API and compatibility boundary.

## Finding
GA version 2 uses typed state parts, nonblank question instructions and a 32 KiB combined state/questions budget. Choice criteria are descriptions; confidence differs from winning probability. Version 1 retires February 1, 2027.

## Boundaries
Official support for individual components is not end-to-end certification of this plugin. Workspace availability, permissions, model-specific parameters and actual tool payloads require live tests. See [measurements](live-measurements.md) and [counter-evidence](../counter-evidence.md).
````

