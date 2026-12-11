---
id: doc-299
title: OpenCode AI Decide - refresh-targets.md
type: other
created_date: '2026-12-11T22:56:34Z'
updated_date: '2026-12-11T22:56:34Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/refresh-targets.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `43caa49754c3f3834e66ef5a0dc3aaaa2afd105fe3de18417f4d9549d9cf3bfc`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Refresh Targets

| Claim or dependency | Volatility | Last verified | Refresh trigger or cadence | Exact source or query | Downstream artifacts |
|---|---|---|---|---|---|
| Async resolver semantics, scope and ordering | High | 2026-12-11 | Any OpenCode/plugin version change | Compare `session/context.ts`, `session/runner/model.ts`, `session/model-request.ts`, tool model policy against pinned commit | Plugin entry/registry, compatibility matrix |
| Native Responses auth/discovery | High | 2026-12-11 | OpenCode/AI package upgrade | Retest `apiKey:false`, inspect keyless allowlist and `Provider.ApiKey`; rerun native `--smoke` | Bootstrap marker and HTTP auth guard |
| Catalog metadata and principal access | High | 2026-12-11 | Every setup/turn/request; catalog owner refresh | `catalog.list({limit:null})`, `workspaceStatus`, `isAccessible`; then actual service inference for chosen model | Registry, eligibility, quotes |
| AI Decide schema and version | High | 2026-12-11 | API change or migration notice | Official `ai_decide` docs and direct routing benchmark; v1 retires2027-02-01 | REST adapter, 32KiB tests |
| Claude cache translation and controls | High | 2026-12-11 | Databricks Unified API update | Repeat 50k-prefix A→A/A→B→A and compare explicit cached-token counters; verify cache-key/retention support before sending | Warming defaults, telemetry |
| Automatic summary fidelity | High | 2026-12-11 | Model/catalog or compaction prompt changes; before consequential use | Native benchmark `--auto-compaction --rows 900 --compaction-model <real-id>`; add sustained multi-file task before promotion | Test-workspace native summary model, acceptance |
| Native background compaction | High | Source 2026-12-11 | Before claiming runtime quality/latency benefit | Test background summary race/cancellation/consumption with engineering task; current accelerated benchmark uses background:false | Compaction config/recommendation |
| Cache warming cost and stable prefix | High | 2026-12-11 | Only after prefix issue is resolved | One process-local `--warming` probe, then retention-duration comparison; no periodic schedule | warming:false |
| Tool/MCP schema coverage and partial failure | High | 2026-12-11 | New model/tool/MCP or API change | Verify actual serialized function schemas; cancellation/429/partial-stream probes with side-effect counters | Compatibility/fallback acceptance |
| Paseo native child display | High | Not tested | User requests end-to-end Paseo validation | Use selected OpenCode workspace after explicit authorization; no Paseo source changes assumed | Compatibility matrix |
````

