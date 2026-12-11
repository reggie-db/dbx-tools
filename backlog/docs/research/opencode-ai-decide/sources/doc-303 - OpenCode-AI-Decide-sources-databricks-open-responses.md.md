---
id: doc-303
title: OpenCode AI Decide - sources/databricks-open-responses.md
type: other
created_date: '2026-12-11T22:56:39Z'
updated_date: '2026-12-11T22:56:39Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/databricks-open-responses.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `3ffddcf0aa4d58d9fe2fd138043ba7776000be9881a8a108ee579d148383d662`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# databricks-open-responses

- Publisher: Databricks
- Type: primary official documentation
- Source: https://docs.databricks.com/aws/en/machine-learning/model-serving/query-open-responses-models
- Captured original: [raw/databricks-open-responses.md](raw/databricks-open-responses.md)
- Publication/update date: not independently recorded in this note
- Accessed: 2026-12-11
- Independence group: Databricks product documentation
- Credibility: 5/5 — owning API documentation.
- Recency: 5/5 — retrieved for this implementation.
- Relevance: 5/5 — direct API and compatibility boundary.

## Finding
Stateless full-history requests and function-tool compatibility are documented. Opaque reasoning must round-trip within its supported model context; this is not proof of portable native checkpoints.

## Boundaries
Official support for individual components is not end-to-end certification of this plugin. Workspace availability, permissions, model-specific parameters and actual tool payloads require live tests. See [measurements](live-measurements.md) and [counter-evidence](../counter-evidence.md).
````

