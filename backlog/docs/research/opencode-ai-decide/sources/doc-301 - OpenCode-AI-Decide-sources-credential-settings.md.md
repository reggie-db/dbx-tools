---
id: doc-301
title: OpenCode AI Decide - sources/credential-settings.md
type: other
created_date: '2026-12-11T22:56:36Z'
updated_date: '2026-12-11T22:56:37Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/credential-settings.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `6c585ead49938c303cf321fb1581f8d5b2063a26c72013d59b77c0fbb76c3598`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Native credential-derived settings

- Publisher: OpenCode / Anomaly
- Type: primary upstream implementation
- Source: https://github.com/anomalyco/opencode/blob/891bb1ba27226896e237752663fa4d9e5067ed1d/packages/core/src/plugin/provider/credential-settings.ts
- Capture: [raw/credential-settings.ts](raw/credential-settings.ts)
- Version: v2.4.5; accessed2026-12-11
- Independence group: OpenCode implementation
- Credibility 5: owning source; recency 5: installed release; relevance 3: inspected as a possible cause of auth/discovery failure.

Built-in provider plugins can derive selected settings from stored connection
metadata and reload when a connection changes. This does not establish the
cause of the false-key discovery failure; no built-in credential lifecycle was
copied or patched. Real Databricks header refresh stays with `@dbx-tools/auth`.
See [installed owners](installed-packages.md).
````

