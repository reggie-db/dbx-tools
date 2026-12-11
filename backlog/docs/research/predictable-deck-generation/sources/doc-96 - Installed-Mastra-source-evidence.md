---
id: doc-96
title: Installed Mastra source evidence
type: other
created_date: '2026-12-11T22:44:13Z'
updated_date: '2026-12-11T22:47:58Z'
---
---
source_id: mastra-installed
title: Installed Mastra execution and instruction APIs
author_or_publisher: Mastra installed packages
source_type: observation
evidence_level: primary
independence_group: mastra
url_or_path: node_modules/@mastra/core and packages/js/node/appkit-mastra/node_modules/@mastra/mcp
published_or_updated: 2026-12-09
accessed: 2026-12-09
credibility_score: 5
recency_score: 5
relevance_score: 5
---

# Installed Mastra source evidence

## Key evidence
- Versions: core 1.86.0, MCP 2.11.0, ai 7.0.183, quickjs 0.1.6, isolated-vm 0.1.4.
- Core `dist/loop/types.d.ts:32-54`, `dist/agent/agent.types.d.ts:708-725` and `dist/run-registry-Bx06ZIN_.js:69203-69300,74025-74069`: `toolCallConcurrency` defaults to 10; default `available` strategy falls to one if any available tool requires approval or can suspend. `called` considers emitted calls but sacrifices eager eligibility; explicit `eagerToolExecution:true` is rejected for durable agents. A called gated tool still serializes the batch.
- MCP `dist/client/types.d.ts:248-263`, `dist/index.js:16825-16836,17375-17410,17523-17529`: initialization instructions are retained in tool definitions and restored on hydration. Core run-registry `:82841-82876,86145-86155,89957-89962,83468-83472` deduplicates and adds them as a system message. Default limit is 512 characters; the current slides server sends 729.
- Core `dist/workflows/workflow.d.ts:279-343,396-411,714-726`: native parallel, foreach, agent/tool and cancellation APIs; `dist/workflows/types.d.ts:799-821` documents dynamic foreach concurrency.
- Code-mode implementation `dist/tools-CDfyMpzN.js:119-151,355-375,478-505` and quickjs `dist/transport.d.ts:29-41`: independent external RPCs can be in flight concurrently. No resource-level deck-write scheduler is provided by this mechanism.
- Current host defaultOptions does not configure concurrency. Code mode already recommends Promise.all for independent calls and distinguishes same-resource mutations (`packages/js/node/appkit-mastra/src/agents.ts:589-608,879-919,1130-1147`). Current `MastraAgentDefinition` lacks native per-agent workflows/subagents fields (`:376-456`) although host registers top-level agents and workflows (`src/config.ts:335-392`).

## Claim effects
Supports H4, partially refutes missing-instruction theory, and establishes a concrete concurrency hypothesis to measure. Does not prove the failed turn used these exact artifacts.

## Limitations
Bundled file names and offsets change with versions. Source inspection is not a provider prompt capture or timing experiment. The active host files were concurrently dirty.

## Score rationale
Credibility 5: direct first-party specification, documentation, or reproducible source inspection. Recency is based on access and comparison to the installed or checked-out version, not an assumed publication date. Relevance follows the exact instruction, orchestration, target, or brand question; discovery-only sources are not substantive corroboration.

## Follow-up
Recheck the named public API and installed source after dependency or native-service upgrades; verify actual request-context and durable execution behavior in focused regression tests.
