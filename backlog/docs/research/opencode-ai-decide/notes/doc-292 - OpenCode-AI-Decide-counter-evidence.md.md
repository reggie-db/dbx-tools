---
id: doc-292
title: OpenCode AI Decide - counter-evidence.md
type: other
created_date: '2026-12-11T22:56:26Z'
updated_date: '2026-12-11T22:56:26Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/counter-evidence.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `5ac62575ae545837a11eb573eaef561925ce26c9af5bb6b1271bdfa693d99324`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Counter-Evidence Pass

## Leading Conclusion Tested
The combined public APIs are sufficient for a usable native agent, and dynamic
routing, native compaction and warming will reduce cost without losing state.
The second part is a hypothesis, not an implementation premise.

## Disconfirming Searches
| Search or test | Source types checked | Result | Effect on confidence |
|---|---|---|---|
| Resolver ordering audit | Installed declarations and pinned source | Tool snapshot precedes resolve despite broad SDK wording | Requires generic edit/write for cross-family auto; do not claim complete destination-specific tool construction |
| Proprietary vs open-weight OpenAI probe | Direct Responses and native driver | GPT-OSS accepted protocol probes but native streamed empty arguments | Exclude open-weight GPT until tested/fixed; test proprietary GPT separately |
| Exact field recall after automatic compaction | Native runtime, serialized request and summary | Nano completed summary but omitted fields present in request, twice | A succeeded compaction event is insufficient; configure measured Sonnet in test workspace |
| Summary-quality alternative | Native Opus and Sonnet runs | Both passed exact recall; Opus threshold turn ~67.6s vs Sonnet ~5.9s | Highest rank is not automatically best practical summarizer |
| Availability failure | Quality-selection probe | Catalog-listed Fable inaccessible, HTTP404 | Filter registry and benchmark through current workspace access; still not proof of service EXECUTE |
| Warming prefix audit | Serialized tools, prefix hashes, native usage | Generated prefix added a machine-configured structured-output tool; 56,627 extra writes, zero extra reads | Leave warming off; no claimed savings/retention benefit |
| Name-only decision criteria | Eight AI Decide calls then eight revised calls | Names-only chose Luna for every task; rich criteria selected Sonnet for ledger tasks | Include descriptions/prices/domain ranks at choice boundary; no quality equivalence claim |
| Keyless auth alternatives | Final native smoke | Missing apiKey failed auth; apiKey:false failed model discovery with JSON error | Use a non-secret bootstrap marker and refresh real headers at final HTTP boundary |
| Native token/cost reporting | Native events vs catalog quote helper | Some model rate metadata absent, native cost reports0 | Do not report free inference; use separately labeled catalog scenarios |

## Alternative Explanations
- Cache reads can predate a benchmark; the initial GPT call already read a
  previously established prefix. This is not a controlled cold-cache experiment.
- Sonnet/Opus recall improvements may depend on these prompts and one sample.
  Differences in system/tool prefixes, cache state and summary content also
  affect latency and cost.
- Warming was observed once over seconds, not across a cache expiration period;
  no conclusion about long-term retention follows.
- Stronger route selection is not evidence that a stronger model was needed,
  succeeded, or lowered total task spend.

## Failure Conditions and Edge Cases
- Full MCP schemas/counts, images, heavy reasoning replay, parallel tools,
  structured outputs, cancellation and partial-stream retries are unverified.
- Dynamic switching can lose a model-specific prefix cache. Native opaque
  compaction is left disabled; no server-side response ID is shared.
- The router sees excerpts, not the exact native serialized token occupancy.
  Native preflight remains authoritative; provider-hard-limit behavior is not
  certified by the accelerated reserve test.
- A renamed native model or future plugin API can change editing policy.
- Unknown/unavailable router output surfaces an error; automatic fallback and
  cooldowns have not been implemented.

## Changes to the Synthesis
Adopt a bounded test installation, keep affinity through active tool loops, use
native Sonnet summary compaction in that workspace, keep warming off, preserve
all negative runs, and leave quality/savings and general recovery explicitly
open. See [synthesis](synthesis.md) and [measurements](sources/live-measurements.md).
````

