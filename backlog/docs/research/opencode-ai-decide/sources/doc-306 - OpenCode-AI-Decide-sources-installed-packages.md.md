---
id: doc-306
title: OpenCode AI Decide - sources/installed-packages.md
type: other
created_date: '2026-12-11T22:56:42Z'
updated_date: '2026-12-11T22:56:42Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/installed-packages.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `4609e60e03c20e98e8107c4ce93ac67f1b1e86452f938f3ca9bd17cbeeec1cd6`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Installed owning packages

- Publisher: dbx-tools and OpenCode
- Type: primary installed declarations/source; inspected 2026-12-11
- Versions: @dbx-tools/auth 0.11.53, @dbx-tools/shared-core 0.11.53, @dbx-tools/dbx-model-catalog 0.3.4, OpenCode/plugin/schema/client 2.4.5
- Evidence: package lock and installed public exports in `.scratch/ai-decide-chat/opencode/node_modules`
- Independence groups: dbx-tools implementation; OpenCode implementation
- Credibility: 5/5 — exact installed interfaces; recency: 5/5 — tested installation; relevance: 5/5 — direct owners

## Findings
Use `createAuthClient` for explicit profile/host/token authentication, `createModelCatalogClient` for effective catalog and access, `parseOpts` for schema environment resolution, public `Plugin.define`, provider/model transforms, session hooks and storage for integration. This installed shared-core predates `resolveOpts`; do not invent that export. Catalog `list()` is paginated at 50; use `list({ limit: null })` for registry construction.

The installed native Responses driver delegates to `Provider.apiKey([])`.
Its public `Provider.ApiKey` type permits `false`, but the running OpenCode
discovery failed with that setting in this test. The integration uses a
non-secret bootstrap marker and final HTTP header refresh instead of putting a
real token into model settings. [Live results](live-measurements.md#final-standalone-smoke)
take precedence over an assumption based on the wider driver type alone.

The CLI's main command has no `--model` flag in 2.4.5. The isolated workspace's
native `model` configuration selects `databricks/auto`; launch with
`opencode --standalone` and use the normal model picker.

## Limitations
Catalog access differs from actual service EXECUTE permission and runtime compatibility. Catalog descriptions/prices/ranks/latency have independent freshness. Cost metadata can be incomplete. See [measurements](live-measurements.md).
````

