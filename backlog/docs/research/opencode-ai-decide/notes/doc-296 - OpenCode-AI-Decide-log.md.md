---
id: doc-296
title: OpenCode AI Decide - log.md
type: other
created_date: '2026-12-11T22:56:31Z'
updated_date: '2026-12-11T22:56:31Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/log.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `e7edea67863d124545f3b0bf185bb85ebd96ca5d43fd6fb48e7fb7777cafedc7`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Log

- [2026-12-11] create | Bundle created
- [2026-12-11] ingest | Saved full handoff and prior experiment findings; scope changed to standalone OpenCode, no Paseo/runtime UI, no gateway or source patch.
- [2026-12-11] ingest | Parallel read-only audits covered official Databricks support, actual async resolver ordering, native compaction and cache warming; captured pinned v2.4.5 sources and owning installed APIs.
- [2026-12-11] ingest | Wrote initial compatibility matrix before advanced routing; proprietary GPT and Claude direct Unified Responses text/stream/function round trips passed; native GPT-OSS streamed empty tool arguments, excluded pending verification.
- [2026-12-11] ingest | Implemented native provider/model transforms, direct GA AI Decide v2 routing, actual catalog metadata/availability, virtual policies and persisted independent affinity. No custom inference/session/history/tool implementation.
- [2026-12-11] ingest | Native long-prefix sequence observed55,808 GPT cache reads on repeat and switch-back, manual portable summary recall and independent GPT-parent/Claude-child routing. Claude repeat reads 0.
- [2026-12-11] ingest | One process-local native warmer produced56,627 extra cache writes, no extra reads and changed tools. Warming remains off; no periodic schedule installed.
- [2026-12-11] ingest | Preserved failed name-only router criteria; eight rich-criteria routing calls selected Haiku for rename, Sonnet for ledger tasks, Luna for long logs; median direct router 246.2ms, no returned rationale.
- [2026-12-11] ingest | Preserved compaction negative results: ambiguous labels caused read/search work; current/economy nano omitted literal fields; unavailable quality model404 exposed missing access filter.
- [2026-12-11] ingest | Corrected availability and repeated native auto compaction. Opus and Sonnet each passed four-field recall; threshold turns 67.62s and5.88s. Native summary estimates$0.322140/$0.160838. Chose native Sonnet summary model only in test workspace.
- [2026-12-11] ingest | Final review tightened freshness checks, post-assignment affinity commit, routing projection and outbound method/endpoint/model guards. Auth initialization failures preserved; working non-secret bootstrap marker and fresh final HTTP headers verified.
- [2026-12-11] ingest | Moved benchmarks/results into standalone package; old script paths import the new owners only. Frozen package installation, strict TypeScript,17 deterministic tests and native GPT pwd/Claude replay/auto smoke passed. Verified main CLI uses workspace model config rather than --model.
- [2026-12-11] status | Kept active: isolated-test implementation works, but sustained compaction quality, full MCP/tool schemas, partial-stream fallback, quality/savings and Paseo display remain acceptance gaps.
- [2026-12-11] ingest | Strengthened protocol script to fail on missing models/calls/completions/text; all ten direct GPT/Claude requests passed. Verified a new model-unspecified native session uses workspace auto at inference; corrected creation-time-default test assumption and retained failed result.
- [2026-12-11] lint | Standalone frozen install/typecheck and17 tests/89 assertions pass; combined focused suite typecheck and47 tests/201 assertions pass. Project-docs lint reports no findings; git diff --check passes.
````

