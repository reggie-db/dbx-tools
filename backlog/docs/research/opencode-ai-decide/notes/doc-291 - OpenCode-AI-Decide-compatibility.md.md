---
id: doc-291
title: OpenCode AI Decide - compatibility.md
type: other
created_date: '2026-12-11T22:56:24Z'
updated_date: '2026-12-11T22:56:25Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/compatibility.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `13119d3f484ca47947bdb9dbb1a7b2812b5e98d50f35ac1e6348b8ba4f6ec004`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Compatibility spike — December 11, 2026

Authority: installed OpenCode/plugin SDK 2.4.5 and upstream tag `v2.4.5`
(`891bb1ba27226896e237752663fa4d9e5067ed1d`). Source captures are in
`sources/raw`. The initial matrix preceded the independent routing
implementation; this revision includes the later native probes. HTTP200 alone
does not verify native agent execution. See [measurement procedures and raw
results](sources/live-measurements.md) for exact test scope.

## Existing support to build on

- **Databricks officially documents OpenCode**, including `ug opencode`, model
  configuration, MCPs and skills. The manual example uses separate native
  Anthropic and Gemini adapters, **not** one Responses provider or ai_decide.
  Source: `sources/raw/databricks-opencode.md`, retrieved from
  `https://docs.databricks.com/aws/en/ai-gateway/coding-agent-opencode.md`.
- Databricks recommends **Unified Responses** at
  `/ai-gateway/mlflow/v1/responses` for querying models across providers.
  Source: `sources/raw/databricks-query-services.md`.
- OpenCode already ships a Databricks provider plugin. It handles environment
  authentication, hostname templates and Claude-native cache markers.
  Source: `sources/raw/opencode-databricks.ts`.
- OpenCode ships `@opencode/ai/providers/openai-compatible/responses`. Reuse this
  driver rather than implementing inference, SSE decoding or agent tools.
  It defaults to `store:false` and requests encrypted reasoning. Real inference
  uses catalog `system.ai.*` service aliases. The registry filters runtime access.

## Extension points

| Question | Finding | Evidence / remaining test |
|---|---|---|
| Async model resolver? | Supported; awaited `experimental.model.resolve` | Installed `promise/session.d.ts`, `session-runner-model.ts` |
| Timing / frequency? | Each primary step and retry; separate title/compaction/generate kinds | `session-context.ts`, `session-runner-llm.ts` |
| IDs/context? | Session ID, agent ID, operation kind, mutable model ref. Prompt and persisted context available through separate public APIs | Installed SDK; context not embedded in resolve event |
| Current prompt? | `prompt` hook plus `session.context()` after restart | Existing prototype exercised context retrieval |
| Same provider? | Enforced; cross-provider refs rejected | `session-runner-model.ts` |
| Resolved model recorded? | Request/assistant records use resolved ref; user's selection remains virtual | Source and native mixed-family/child results verified |
| Before system/request transforms? | Before transcript, history conversion and request construction | `session-context.ts:242–259`, `session-runner-llm.ts:262–300` |
| Before tool selection? | **No, not fully.** Tool snapshot chosen from unresolved model in `select()`, before `load()` resolves it | `session-context.ts:175–200`; SDK prose overstates ordering |
| Model-specific editing? | GPT-5+ name matching uses patch; others use edit/write. Virtual model retains its pre-resolution tool policy | `tool-model-policy.ts`; no source patch planned |
| System prompt family? | Current system template is shared; tool guidance depends on actual snapshot | `session-system-prompt.ts` |
| Context checks? | Resolved limits feed compaction before inference | Source and accelerated45k reserve smoke; not a provider-hard-limit test |
| Native children? | Resolver uses each actual session/agent, independent stored affinity | Live parent GPT Luna, native explore child Claude Haiku; parent continued |
| Retry hook? | Exists and is awaited. Cross-model retry after a partial stream not yet proven safe | `session-runner-retry.ts`; don't add automatic cross-family retry yet |
| Persistent affinity? | Public plugin `storage` get/set/remove available | Installed `promise/storage.d.ts` |
| Compaction? | Native summary auto/background compaction exists; defaults keep 15k, auto/background true | Manual mixed-family recall and foreground auto threshold tested. Nano summaries lost fields; Sonnet/Opus passed once each |
| Per-model summary/native mode? | `settings.compaction.type` exists in provider/model schema | Installed schema; select summary for routing models |
| Cache warming? | Native mechanism works; disabled by default | One process-local attempt added 56,627 cache writes, no reads; prefix tools differed |

## Live protocol observations

Procedure: `bun scripts/responses-spike.ts --profile <resolved-profile>`, using
`@dbx-tools/auth` and catalog-provided `system.ai.*` service aliases, public test
prompts, 256 output-token cap, no inference proxy or protocol fallback.
Results now belong to the standalone package:
`.scratch/ai-decide-chat/opencode/events/responses-spike.json`.

| Test | Observation | Scope |
|---|---|---|
| Proprietary GPT-5.4 nano text / streamed HTTP / function call / tool result | All HTTP200 | Native driver also completed one `pwd` execution |
| Claude Haiku 4.5 text / streamed HTTP / function call / tool result | All HTTP200 | Native driver replayed prior GPT tool result without rerunning it |
| GPT-OSS | Simple protocol accepted; native streamed function arguments were empty | Excluded from current registry pending fix |
| `store:false` | Accepted in those tests | No server-side response continuation used |
| encrypted-reasoning include | Accepted in streamed tests | Portability not established |
| cache counters | GPT repeat/switch-back reported 55,808 cache-read tokens | Claude repeated native requests reported 0; no general caching claim |
| tool result replay / mixed family | Simple completed call/result replay passed in both directions at protocol level; native GPT→Claude passed | Not all proof types or tools verified |
| native OpenCode Responses driver | Both proprietary GPT and Claude passed native execution/replay | All tested inference stayed on `/responses`; earlier native `/messages` error is a separate prototype |
| cancellation, parallel tools, structured output, images | Pending | Model-specific support must be tested |

## Portability and caching boundaries

Official Open Responses docs say conversations are stateless: no
`previous_response_id` or server-side storage. Preserve full explicit history.
Opaque reasoning must round-trip for same-model continuation. Gemini additionally
requires opaque function-call content; **do not enable unverified Gemini routing**
by assuming text/tool reconstruction is sufficient.

OpenCode's native Databricks plugin configures Claude cache breakpoints for the
native protocol. That is **not evidence** those fields work through Responses.
Do not forward Anthropic-native compatibility flags speculatively. Likewise,
prompt cache keys, retention and native compaction remain unverified.

## Implementation gate

The existing public Responses driver, catalog-backed models and public resolver
are implemented. Native tools/history/compaction remain the owners. The
pre-resolution editing-policy limitation is documented, not patched.

| Area | Current status |
|---|---|
| Standalone package/config | Frozen dependencies, strict TypeScript,17 deterministic tests and native final/default-session smoke pass; no parent/Paseo runtime imports |
| Authentication | Explicit configured profile or host+token; fresh headers at model and final HTTP boundary. Missing bootstrap/false-key alternatives failed; non-secret marker works |
| Routing | Six virtual policies; hard eligibility, compact cross-tier v2 choice, validated result, per-session affinity; explicit real selection bypasses AI Decide |
| Telemetry | Private JSONL with confidence, actual rationale/null, routing/preparation latency, native step/token/cache/compaction/child data; full-content trace opt-in |
| History | Native stateless full-history transport and native proof filtering; no custom sanitizer |
| Context | Native resolved-window preflight and summary compaction; estimate-only router fallback to largest effective-input model. True provider limit not tested |
| Summary quality | Manual recall and Sonnet/Opus foreground auto smoke pass; nano literal recall fails; sustained repeated/background compaction quality open |
| Cache | GPT prefix reads and switch-back observed; Claude hit behavior, keys/retention and warming benefit unresolved |
| Subagents | One native independent child plus parent continuation passes; concurrent and Paseo display untested |
| Recovery | Native same-model retries remain; router failures surface. No automatic cross-family inference retry/cooldown or partial-operation replay |
| UI | Normal OpenCode UI; no new test interface, no expandable routing timeline item. Details are in files |

Quality/savings comparison, native opaque compaction, parallel tools, images,
structured output, cancellation, full MCP schemas and Paseo subagent display
are **not acceptance-complete**. Source-only support and one successful run are
not production certification.

## Source map

The [provider](sources/provider.md), [runtime resolver](sources/model-resolver.md),
[step runner](sources/session-runner-step.md),
[main runner](sources/session-runner-index.md),
[model request builder](sources/session-model-request.md),
[configuration layering](sources/opencode-config.md) and
[installed owners](sources/installed-packages.md) explain the native mechanics.
[Databricks built-in plugin](sources/opencode-databricks.md) and
[Responses/provider docs](sources/opencode-providers.md) identify the reused
parts. [Background compaction](sources/session-compaction-background.md),
[warming](sources/opencode-warming.md) and
[warming config](sources/opencode-warming-config.md) are evaluated separately
from the primary inference loop.
````

