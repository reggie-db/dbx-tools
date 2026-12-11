---
id: doc-297
title: OpenCode AI Decide - plan.md
type: other
created_date: '2026-12-11T22:56:32Z'
updated_date: '2026-12-11T22:56:32Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/plan.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `a08560700638605499454af95b791259890779470233cabd3599693612a0094d`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
---
topic: opencode-databricks-routing
created: 2026-12-11
status: active
freshness_window: installed-version and current upstream revision
---

# Research Plan: opencode-databricks-routing

## Question
Can one native OpenCode Responses provider safely route Databricks models across families?

## Decision or Deliverable
Implement an OpenCode-only plugin with real models and virtual routing policies. The verbatim user handoff is the full acceptance checklist. Deliver the written compatibility matrix before advanced routing.

## Scope
- Included: native public extensions, direct ai_decide, Unified Responses, model-specific construction, history/tool portability, summary compaction, affinity, usage and native children.
- Excluded: Paseo hooks/UI/provider reimplementations, changes to Codex/Claude, inference proxy, source patches, tool/MCP filtering, custom sandbox, and persistent cache-warming schedules. One bounded native warming attempt was measured.
- Definitions: discovery is not inference verification; model ranking is not task-success probability; unavailable metrics are not zero.
- Time horizon: ordered implementation phases, beginning with an inexpensive compatibility spike.

## Prior Knowledge
- Existing artifacts: `.scratch/ai-decide-chat`, `.scratch/model-routing-lab`, and [prior findings](prior-findings.md).
- Owners: `@dbx-tools/auth` 0.11.53; `@dbx-tools/dbx-model-catalog` 0.3.4; installed OpenCode and plugin SDK 2.4.5.
- Direct ai_decide initially used the previously exercised v1 contract. Official research established GA v2 typed state; the standalone adapter and live probes now use v2 at `/api/2.0/ai-functions/ai-decide`. Preserve this distinction from the historical prototype.
- Assumptions to verify: hook ordering, destination limits, native Responses driver, actual Unity Gateway service IDs/permissions, mixed-family reasoning/tool history, caching and compaction semantics.

## Ordered phases
1. Compatibility spike: source/installed contract verification plus live Unified Responses GPT/Claude streaming/tool probes; write the matrix.
2. Basic provider: native Responses driver, catalog-backed accessible real models, capabilities/limits/pricing provenance and direct explicit selection.
3. Routing: validated REST adapter; hard eligibility; auto/fast/economy/deep/auto-gpt/auto-claude; independent affinity; operation-specific policies. Default adaptive retains a model during tool loops.
4. Portable history: both family-switch directions, completed tools, restart/resume; only proven necessary public-hook transformations.
5. Caching/compaction: native summary compaction; measure cache counters, prefix changes and engineering-state retention. Evaluate one bounded native warming attempt; leave warming/native compaction off by default.
6. Native children and unchanged Paseo consumption.
7. Hardening: native safe retries/cooldowns, config validation, reproducible installation, limitations.

## Source Strategy
| Need | Preferred primary source | Independent secondary source | Fallback |
|---|---|---|---|
| API and ordering | installed declarations and pinned upstream source | reproducible native behavior | explicit not-tested status |
| Databricks semantics | official documentation | actual workspace responses | failure recorded without protocol substitution |

## Freshness Model
- Expected change rate: high.
- Freshness window: installed release and recorded upstream commit.
- Reason: these experimental APIs and deployed endpoints change independently.

## Budget and Stopping Conditions
- Budget: bounded source inspection and low-token probes first; 50k–100k cache tests only after basic compatibility succeeds. Completed one native long-prefix cache/manual-compaction/child sequence, five automatic-compaction strategies/trials plus an availability failure, one warming attempt, eight routing calls per ablation, and final native smoke tests. No background benchmark traffic remains.
- Stop when: each phase has a written source/live/unknown matrix; do not silently substitute protocols for failed Unified Responses.
- Completion criteria: all handoff acceptance tests exercised or explicitly documented as unsupported; no invented savings/quality claims.

## Promotion Targets
- Specifications: package README and public configuration.
- Decisions: [synthesis](synthesis.md#implementation-decisions) and package README record the experimental choices; defer formal ADRs until this leaves scratch status.
- Documentation: this evidence bundle and append-only log.
- Skills: no skill or personal-memory update requested.

## Current phase boundary

Phases 1–3 have a working minimal path. Phases 4–6 have recorded native smoke
coverage, not the entire handoff matrix. Phase 7 remains partial: strict
configuration, private telemetry, freshness checks and validated routing results
are implemented; automatic cross-model retries/cooldowns are not. Keep this
topic active and preserve failures alongside successes.
````

