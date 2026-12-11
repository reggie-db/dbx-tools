---
id: doc-294
title: OpenCode AI Decide - hypotheses.md
type: other
created_date: '2026-12-11T22:56:28Z'
updated_date: '2026-12-11T22:56:29Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/hypotheses.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `60a3f47c779627ef0021d159f67aabf5036441c5c3632771e808540bb0231861`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Hypotheses

| ID | Claim | Supports if | Refutes if | Current status |
|---|---|---|---|---|
| H1 | Resolution is asynchronous and early enough for every destination-specific construction choice | Actual selection controls prompts/tools/limits before request | Any choice runs earlier | **Mixed:** awaited resolver precedes request/limits, but tool snapshot is earlier; [source](sources/session-context.md), [tool policy](sources/tool-model-policy.md) |
| H2 | One native Responses driver works for proprietary GPT and Claude here | Both stream and complete tool round trips on one Responses URL | One needs another protocol | **Supported for tested models/tools:** [live probes](sources/live-measurements.md#protocol-and-native-tools); no claim for every model/MCP schema |
| H3 | Completed tools remain portable across family switches | Replay works without duplicate execution | Proof rejection or tool reruns | **Supported for simple probes:** both directions at protocol level and native GPT→Claude replay; images, parallel calls and heavy reasoning remain unknown |
| H4 | Affinity can preserve reported cache reads, including switch-back reuse | Cache counters, not just latency, show reads | Counters absent or reads vanish | **Supported for tested GPT prefix; mixed across families:** 55,808 reads on repeat/switch-back; Claude repeat reported zero; no billed-savings conclusion |
| H5 | Native automatic summary compaction always retains required engineering-state literals | Every configured summary strategy passes exact recall | A completed summary loses a required field | **Refuted as universal claim:** nano failed twice; Sonnet/Opus passed once each; sustained task fidelity unknown |
| H6 | Native children independently resolve virtual models | Independent child route and successful parent continuation | Routing is parent-only | **Supported for one native explore child:** parent GPT Luna, child Claude Haiku; concurrent/Paseo display untested |
| H7 | Native retry hook proves cross-model fallback is side-effect-safe | Failure injection proves no tool duplication | Partial operation can replay | **Unknown:** hook exists, safety not demonstrated; no custom cross-family retry enabled |
| H8 | Native warming improves cache utilization in this integration | Same-prefix extra reads or retention justify cost | Prefix changes and only writes increase | **Not supported by the one-attempt smoke:** extra 56,627 writes, no extra reads, tools differed; retention benefit remains unknown |
| H9 | Catalog descriptions and comparative criteria change router behavior | Hard tasks can select stronger tiers | All cases remain on cheapest tier | **Supported for measured routing-only ablation:** names-only chose Luna throughout; descriptive criteria selected Sonnet for ledger migration/architecture |

Each outcome links to the [measurement dataset](sources/live-measurements.md),
[source index](evidence-matrix.md) and [counter-evidence](counter-evidence.md).
Source-only findings are not live compatibility; one successful run is not a
quality or savings conclusion.
````

