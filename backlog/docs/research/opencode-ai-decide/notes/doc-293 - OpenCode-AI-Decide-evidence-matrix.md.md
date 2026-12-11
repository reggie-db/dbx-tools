---
id: doc-293
title: OpenCode AI Decide - evidence-matrix.md
type: other
created_date: '2026-12-11T22:56:27Z'
updated_date: '2026-12-11T22:56:28Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/evidence-matrix.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `acadaccb8d274ef748b2a2d3a938de387ff0fdac12b9364138f18c2e64113c09`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Evidence Matrix

| Claim ID | Material claim | Supporting sources | Opposing sources | Independent groups | Primary evidence | Status | Confidence |
|---|---|---|---|---:|---|---|---|
| C1 | Official Databricks OpenCode support exists, but does not certify this combined plugin | [Official guide](sources/databricks-opencode.md), [Unified API](sources/databricks-query-services.md) | Guide uses native family protocols | 1, Databricks docs | Yes | Verified component support; composition is ours | High |
| C2 | Public async same-provider resolution is usable in installed 2.4.5 | [Resolver](sources/session-runner-model.md), [installed API](sources/installed-packages.md), [live](sources/live-measurements.md) | Experimental API/version drift | 2, implementation + workspace observation | Yes | Source and runtime verified | High for this version |
| C3 | Resolver precedes all tool decisions | [SDK prose](sources/installed-packages.md) | [Tool snapshot ordering](sources/session-context.md), [ID policy](sources/tool-model-policy.md) | 1, OpenCode implementation | Yes | Refuted: tools snapshot earlier | High |
| C4 | One Responses URL can serve proprietary GPT and Claude native tool loops | [Native driver](sources/opencode-providers.md), [protocol and native probes](sources/live-measurements.md#protocol-and-native-tools) | GPT-OSS streamed empty tool arguments; other schemas untested | 2, implementation + endpoint observation | Yes | Supported for recorded models/tools | High within test scope |
| C5 | Mixed-family completed function calls can be replayed | [Databricks contract](sources/databricks-open-responses.md), [native normalizer](sources/session-runner-to-llm-message.md), [live](sources/live-measurements.md#protocol-and-native-tools) | Images, parallel tools and opaque checkpoints untested | 3, docs + implementation + observation | Yes | Partial portability established | Medium |
| C6 | Resolved limits feed native summary compaction | [Runner](sources/session-runner-llm.md), [compaction](sources/session-compaction.md), [threshold probe](sources/live-measurements.md#automatic-compaction) | UTF-8 estimate is not serialized request; cheap summaries lost fields | 2, implementation + observation | Yes | Native preflight verified; universal quality refuted | Medium |
| C7 | Prompt caching survives GPT switch-back in tested prefix | [Live counters](sources/live-measurements.md#cache-and-manual-compaction) | Claude repeated requests reported zero reads | 1, single workspace dataset | Yes | Single-source live result | High for historical result, low generalization |
| C8 | Native warming is beneficial | [Native mechanism](sources/opencode-warming.md) | [One-attempt result](sources/live-measurements.md#native-warming) adds writes without reads | 2, implementation + observation | Yes | Mechanism works; benefit unproven | Low benefit confidence |
| C9 | Native children independently route and return results | [Runner](sources/session-runner-index.md), [live parent/child](sources/live-measurements.md#native-subagent) | Concurrency/Paseo event rendering not tested | 2, implementation + observation | Yes | One child supported | Medium |
| C10 | Rich AI Decide criteria respond differently to task risk | [v2 contract](sources/databricks-ai-decide.md), [ablation](sources/live-measurements.md#routing-criteria-and-latency) | Names-only failure; no executed quality evaluation | 2, docs + observation | Yes | Routing behavior measured, not savings | Medium |
| C11 | Plugin credentials need not live in model settings | [Installed driver auth](sources/installed-packages.md), [discovery](sources/model-snapshot.md), [final smoke](sources/live-measurements.md#final-standalone-smoke) | Omitting key failed; apiKey:false discovery failed | 2, implementation + observation | Yes | Non-secret bootstrap plus fresh final HTTP headers passes | Medium |
| C12 | Standalone package does not depend on Paseo or legacy parent | [Package/tests](../../../.scratch/ai-decide-chat/opencode/README.md), [build import test](../../../.scratch/ai-decide-chat/opencode/plugin.test.ts) | Existing global environment adds a Paseo-named structured-output tool | 1, local implementation/test | Yes | Independent import graph and native smoke verified | High for dependency boundary |
````

