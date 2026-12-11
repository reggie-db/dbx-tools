---
id: doc-355
title: OpenCode AI Decide - synthesis.md
type: other
created_date: '2026-12-11T22:57:46Z'
updated_date: '2026-12-11T22:57:47Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/synthesis.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `660b328577c6aa0ce5a10306fe8e4091361f825abc5dec31bd64e7813d6ce5b4`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Synthesis: opencode-databricks-routing

## Answer
The public OpenCode 2.4.5 extension points and native Responses driver support
a working standalone Databricks routing experiment without a proxy or Paseo
dependency. The live record establishes selected text/tool/history/compaction/
child paths, not the complete acceptance matrix or a total-task savings claim.

## Material Conclusions

### Native extension points suffice, with an editing-policy limitation
- Confidence: high for this installed version.
- Evidence: [resolver](sources/session-runner-model.md),
  [native context construction](sources/session-context.md),
  [request builder](sources/session-model-request.md),
  [system prompts](sources/session-system-prompt.md),
  [tool policy](sources/tool-model-policy.md) and [live smoke](sources/live-measurements.md).
- Resolution is async and same-provider; resolved model limits/history identity
  are used. Tool snapshots are selected earlier. Generic cross-family auto
  therefore retains edit/write; `auto-gpt` advertises the GPT-like tool policy.
- Recheck on every OpenCode upgrade; no source patch is justified by this
  isolated experiment.

### Official components compose, but the combined integration is experimental
- Confidence: high for component support, medium for the tested composition.
- [Databricks's OpenCode guide](sources/databricks-opencode.md) uses native
  family protocols. [Unified Responses](sources/databricks-query-services.md)
  is separately documented. Their composition with
  [AI Decide v2](sources/databricks-ai-decide.md) is implemented and measured
  here, not officially certified end to end.
- [Native compatibility conversion](sources/session-runner-to-llm-message.md)
  already strips exact-model replay proofs where necessary. Simple completed
  function calls work across families. Do not introduce a second history
  normalizer or native checkpoint store without a demonstrated failure.

### Compaction model quality is a measured tradeoff
- Confidence: medium for the recommendation, low for sustained task fidelity.
- [Automatic trials](sources/live-measurements.md#automatic-compaction):
  nano lost four literals twice; Sonnet and Opus passed once each.
  Sonnet's threshold turn was5.88s/$0.160838 estimated summary cost,
  Opus's67.62s/$0.322140. These are not repeated quality benchmarks.
- Use native `agents.compaction.model` for the measured real Sonnet summarizer
  only in the test workspace. Preserve native automatic/background settings
  and portable summaries; background execution itself was source-audited,
  not certified by the foreground threshold smoke.
- See [native compaction](sources/session-compaction.md) and
  [background implementation](sources/session-compaction-background.md).

### Affinity is justified; warming remains disabled
- Confidence: high that tested GPT prefixes were reused; unknown retention benefit.
- [Observed cache counters](sources/live-measurements.md#cache-and-manual-compaction)
  show55,808 reads on repeat/switch-back. Claude repeat reported 0.
  Caches must not be treated as portable across models.
- [One native warming attempt](sources/live-measurements.md#native-warming)
  added 56,627 writes, no reads, and changed tool prefix. This does not justify
  periodic traffic. Native [warming](sources/opencode-warming.md) and
  [configuration](sources/opencode-warming-config.md) are reused only for probes.

### Routing overhead is small relative to some turns, but savings are unproven
- Confidence: high for recorded latency, low for savings.
- [Eight descriptive-criteria calls](sources/live-measurements.md#routing-criteria-and-latency)
  measured229.9–293.9ms, median 246.2ms. Hard ledger tasks selected Sonnet;
  simple rename selected Haiku. Names-only criteria failed this differentiation.
- Ranks, descriptions and quoted prices guide choices; they do not establish
  quality equivalence, routing-fee break-even, success rate or billed spend.

## Hypothesis Results
| Hypothesis | Status | Reason |
|---|---|---|
| H1 | Mixed | Request and limits are resolved early; tools snapshot earlier |
| H2/H3 | Supported within scope | Two families, streamed/native tool path and simple replay |
| H4 | Mixed | GPT prefix reads observed; Claude cache reuse not established |
| H5 | Refuted as universal claim | Cheap summaries lost required fields |
| H6 | Supported within scope | One native independently routed child returned results |
| H7 | Unknown | No safe partial-stream cross-model fallback proof |
| H8 | Unproven | Warming wrote extra tokens without additional reads |
| H9 | Supported for routing only | Rich criteria changed selections; task quality untested |

## Unresolved Questions
- Complete model/MCP schema/count coverage, parallel tools, image input,
  structured output, reasoning variants and cancellation.
- Sustained repository work across repeated compactions, retained permissions,
  restart affinity and concurrent children.
- Safe cross-family retry/cooldowns after429/5xx/partial stream. Native
  [retry mechanics](sources/session-runner-retry.md) do not prove side-effect safety.
- Cache key/retention support and Anthropic cache translation through Unified
  Responses; native opaque compaction endpoint and cross-model portability.
- Native harness quality/cost comparison and Paseo subagent/timeline display.
- Expandable in-chat stats in standalone OpenCode: not implemented; JSONL details
  are available and do not enter model history.

## Recommendations
Use the isolated workspace for interactive evaluation. Keep full tracing local,
warmers off, measured Sonnet summary compaction on, and pinned real models
available for comparison. Do not advertise production readiness or savings.

## Implementation decisions

- One logical `databricks` provider and native Responses driver for inference;
  `@dbx-tools/auth` and model catalog are the owners of authentication/metadata.
- Direct AI Decide v2 REST; real models plus six virtual policies.
- Adaptive user-turn routing with session-keyed persisted affinity; retain the
  actual model during tool-loop continuation unless no longer eligible.
- Native summary compaction, context accounting, tools/MCPs, subagents,
  permissions and storage. No custom agent transport or history sanitizer.
- Native summary-model configuration is the sole summary policy owner. Never
  encode a Sonnet/Opus model name or price in the registry.
- No automatic cross-family inference replay or periodic warming before
  failures/benefits are measured.
- Non-secret auth bootstrap marker is a pinned-release workaround after two
  failed alternatives; final transport headers always use refreshed auth.
  [Credential-derived native settings](sources/credential-settings.md) were
  inspected, not copied.
- Formal ADRs are deferred while the package remains a scratch experiment.

## Promoted Knowledge
- Current behavior: [package README](../../../.scratch/ai-decide-chat/opencode/README.md)
  and [example config](../../../.scratch/ai-decide-chat/opencode/examples/opencode.jsonc).
- Decisions: experimental choices recorded above; no production ADR yet.
- Evidence: [compatibility](compatibility.md), [matrix](evidence-matrix.md),
  [measurements](sources/live-measurements.md), [refresh targets](refresh-targets.md).
- Skill/personal memory: no changes authorized or made.
````

