---
id: doc-307
title: OpenCode AI Decide - sources/live-measurements.md
type: other
created_date: '2026-12-11T22:56:43Z'
updated_date: '2026-12-11T22:56:43Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/live-measurements.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `e09ce9825b3b390d3b53b9691abd99c8ef25b30e452e577688362ff16be0f8f0`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
---
source_id: live-measurements-2026-12-11
title: Standalone OpenCode and Databricks runtime probes
author_or_publisher: Local experiment
source_type: observation
evidence_level: primary
independence_group: One Mac and Databricks workspace measurement dataset
published_or_updated: 2026-12-11
accessed: 2026-12-11
credibility_score: 5
recency_score: 5
relevance_score: 5
---

# Live measurements — December 11, 2026

## Method and boundaries

The independent package owns the
[native benchmark](../../../../.scratch/ai-decide-chat/opencode/scripts/benchmark-native.ts),
[protocol probe](../../../../.scratch/ai-decide-chat/opencode/scripts/responses-spike.ts)
and [routing benchmark](../../../../.scratch/ai-decide-chat/opencode/scripts/benchmark-routing.ts).
Commands and configuration are in its
[README](../../../../.scratch/ai-decide-chat/opencode/README.md).
The resolved profile was explicitly `DEFAULT` for this workspace, not an
implicit application fallback. Authentication/catalog used their installed
owners. No inference proxy, source patches, tool/MCP filtering, app launch or
global provider configuration changes were used.

Credibility 5: recorded requests, native events, assertions and saved result JSON
are reproducible primary observations. Recency 5: measured on the installed
2.4.5 release. Relevance 5: the actual target endpoint and native agent. These are
one workspace's small-sample results, not independent benchmark replications.
Public ledger text contains no customer data. Local full-content traces also
contain native environment context and must remain private.

## Protocol and native tools

[Protocol results](../../../../.scratch/ai-decide-chat/opencode/events/responses-spike.json)
record proprietary GPT-5.4 nano and Claude Haiku 4.5 through
`/ai-gateway/mlflow/v1/responses`:

- Text, streaming, function-call generation and same-model tool results
  returned HTTP200.
- A completed `echo` call/result could be replayed across both family
  directions, returning `TOOL_OK`.
- `store:false` and encrypted-reasoning inclusion were accepted.
- `firstByteMs` measures first body bytes, **not first generated text tokens**.
- These small probes do not verify parallel calls, images, heavy reasoning
  replay, arbitrary MCP schemas, structured output or cancellation.

An initial GPT-OSS native run emitted empty streamed function arguments despite
the simple protocol probe succeeding. Open-weight GPT remains excluded from the
registered integration; this is not a general claim about the model.
An unconditional `parallel_tool_calls:false` was also rejected by that model.
No speculative universal parameter is sent.

## Final standalone smoke

[Final results](../../../../.scratch/ai-decide-chat/opencode/events/native-final-smoke.json),
session `ses_d99088cacffeK2hSisSvFAc2om`:

| Phase | Observation | User-turn wall time |
|---|---|---:|
| Pinned GPT | Native `pwd` executed exactly once and returned the workspace | 2314ms |
| Switch to Claude | Recalled the existing tool result; completed tool count stayed1 | 1546ms |
| Switch to generic auto | AI Decide resolved a registered model; returned `ROUTING_OK` | 1265ms |

The private server was stopped. These turn wall times include native harness
work and may contain cache effects; they are not routing latency or TTFT.

The [default-selection follow-up](../../../../.scratch/ai-decide-chat/opencode/events/native-default-smoke.json)
also passed native tools/replay/auto and created a session without an explicit
model. At inference it used requested policy `auto`, resolved GPT-6 Luna, and
returned `DEFAULT_MODEL_OK`. The first test incorrectly expected a default
model to be stored immediately at session creation; the native
[runner](session-runner-model.md) selects it at inference. That
[failed assertion](../../../../.scratch/ai-decide-chat/opencode/events/native-default-assumption.json)
is retained rather than reported as a plugin routing failure.

The [strengthened protocol rerun](../../../../.scratch/ai-decide-chat/opencode/events/responses-final-spike.json)
passed all ten requests with explicit status, streaming-completion,
function-argument and expected-text checks. The probe now exits nonzero on a
missing model, function call, completion or expected text instead of silently
skipping failed phases.

Two failed auth alternatives were retained:
[no bootstrap key](../../../../.scratch/ai-decide-chat/opencode/events/native-authless-failed.json)
failed before inference with `provider.auth: Missing auth credential: apiKey`;
[apiKey:false](../../../../.scratch/ai-decide-chat/opencode/events/native-keyless-failed.json)
failed native model discovery with a JSON schema error at `apiKey`. The latter
is an observed release limitation, not a proven general provider defect.

The passing implementation keeps a non-secret bootstrap marker in settings,
refreshes real workspace auth in `model.request`, and applies it again at the
final HTTP hook after validating exact endpoint/method/model identity. Real
tokens are not stored in provider/model settings. See
[installed APIs](installed-packages.md),
[runtime model loading](model-resolver.md),
[discovery merge](model-snapshot.md) and [overlay implementation](aisdk-native.md).

## Routing criteria and latency

Eight calls per version:
[name-only baseline](../../../../.scratch/ai-decide-chat/opencode/events/routing-name-criteria.json)
and [descriptive criteria](../../../../.scratch/ai-decide-chat/opencode/events/routing-benchmark.json).
GA v2.0 direct REST calls contained actual catalog rates, descriptions,
domain-specific ranks/dates, limits, latency provenance, bounded request/history
excerpts and switching-affinity guidance.

| Request | Descriptive-criteria choice, both repeats | Confidence |
|---|---|---:|
| Clearer variable name | Claude Haiku 5.5 | 0.40 |
| Zero-downtime production ledger migration, double-charge prevention, rollback and adversarial tests | Claude Sonnet 5.5 | 0.52 |
| Multi-region ledger protocol with crash/partition/concurrent-retry safety proof | Claude Sonnet 5.5 | 0.41 |
| Long public log summary | GPT-6 Luna | 0.52 |

Descriptive-criteria router latency: minimum 229.9ms, median 246.2ms,
maximum 293.9ms, n 8. Preparation is separately reported. No rationale was
returned. Confidence is the API's reported confidence, not a task-success
probability. Names-only criteria chose Luna for every case. This establishes
different selection behavior, not task-quality improvement or reduced spend.

## Cache and manual compaction

[Native sequence](../../../../.scratch/ai-decide-chat/opencode/events/native-benchmark.json),
session `ses_d992df2ebffebp7H2oQ7JGAWJX`, 1800 public ledger rows:

- Repeated GPT calls reported 55,808 cache-read tokens.
- GPT→Claude→GPT switch-back again reported 55,808 GPT cache-read tokens.
- The initial GPT call already read a cache prefix; this was not a controlled
  cold-cache run.
- Claude repeat processed about 63.8k input and reported 0 cache reads; no claim
  of effective Claude caching follows.
- Manual Claude summary completed in 3511ms and preserved the four literals:
  `repair-routing`, `src/router.ts`, `production-deploy`, `ROUTE_PINE_731`.
- After compaction, Claude processed 22,306 input. Switching to GPT retained
  recall with 932 uncached input plus17,920 cache-read tokens.

These are explicit counters, not cache inference from lower latency. Prefixes
are not portable shared caches across families. Retention keys/controls and
cache-expiration behavior remain untested.

## Automatic compaction

The process-local smoke reserved enough context to trigger native auto
compaction around a45k primary input ceiling; `background:false`,10k retained
tokens,900 public rows appended twice. The summarizers saw about 78.5k input
tokens after native environment/tool context. This is an **accelerated reserve
test**, not a provider-hard-limit test or background-compaction verification.

| Result | Actual summarizer | Threshold-turn wall time | Exact four-field recall | Summary cost |
|---|---|---:|---|---:|
| [Current](../../../../.scratch/ai-decide-chat/opencode/events/compaction-current.json) | GPT-5.4 nano | 4856ms | Failed | Native metadata incomplete |
| [Economy](../../../../.scratch/ai-decide-chat/opencode/events/compaction-economy.json) | GPT-5.4 nano | 3301ms | Failed | Native metadata incomplete |
| [Quality](../../../../.scratch/ai-decide-chat/opencode/events/compaction-quality.json) | Claude Opus 5.5 | 67,622ms | Passed | $0.322140 |
| [Selected Sonnet](../../../../.scratch/ai-decide-chat/opencode/events/compaction-sonnet.json) | Claude Sonnet 5.5 | 5883ms | Passed | $0.160838 |

Summary usage from native `compaction.ended`:
Opus 78,495 input/408 output/0 cache reads;
Sonnet 78,499 input/384 output/0 cache reads. Native cost is a rate-derived
estimate, not an invoice. The threshold-turn timing includes compaction and
the resumed primary reply; it is not isolated summarizer inference latency.

Nano's serialized summary request contained the literals, but its summary
omitted them. A succeeded compaction status therefore did not pass strict
recall; the benchmark exited nonzero. An
[earlier ambiguous-label trial](../../../../.scratch/ai-decide-chat/opencode/events/native-auto-compaction-first.json)
also invented repository work and executed reads/searches; no file edits were
observed. Clear memory-only instructions were used in subsequent trials.

The first
[quality-model attempt](../../../../.scratch/ai-decide-chat/opencode/events/compaction-quality-unavailable.json)
selected catalog-listed but unavailable Fable 5.2 and returned404. Availability
filtering was then fixed in the benchmark and registry. Runtime accessibility
checks still cannot certify all Unity Gateway service permissions.

Configure Sonnet as the native summary model in the isolated workspace based
on this measured middle option. Do not generalize one passing recall exercise
to sustained code modifications, repeated compactions, approvals or recovery.

## Native warming

[One bounded attempt](../../../../.scratch/ai-decide-chat/opencode/events/native-warming.json),
session `ses_d992bb1b7ffeVbJqZbez8MsFIB`:

- Process-local interval 10 seconds/duration 11 seconds; no persisted schedule.
- Generated using the existing GPT-6 Luna affinity, no AI Decide reroute.
- Unified Responses returned200 with native operation `generate`.
- Aggregate cache-write tokens increased from 38,279 to94,906: **56,627 extra
  writes**, zero additional reads.
- Serialized system/tool prefix hash differed from the primary request.
  Warming added the existing machine-configured `paseo_structured_output` tool;
  this plugin does not install or require it.
- `warming:false` remains the test-workspace default. Retention or savings
  benefit was not tested.

See [warming source](opencode-warming.md) and
[warming configuration](opencode-warming-config.md).

## Native subagent

The [native sequence](../../../../.scratch/ai-decide-chat/opencode/events/native-benchmark.json)
also created child `ses_d992db7e6ffea9ICxbe8iasUFU`:
parent virtual `auto-gpt` resolved GPT-6 Luna, child virtual `auto-claude`
independently resolved Claude Haiku 5.5, child listed files, and parent continued
with the returned list. No custom child/session/permission implementation was
added. Concurrent children, child-specific compaction/fallback, every MCP and
Paseo's display are untested.

## Validation and limits

Standalone frozen installation, strict TypeScript and 17 deterministic tests
passed after the integration/auth/projection fixes. The parent legacy suite is
validated separately: strict TypeScript and 47 tests / 201 assertions passed
for the combined legacy/standalone suite. Project-docs lint and `git diff
--check` passed. A bundle import test guards against dependencies on
Paseo, the old installation file and the legacy bridge.

Native token counters can normalize absent details to zero, and native cost 0
can mean missing model rate metadata. Per-step telemetry supplies catalog
short/long scenarios separately, including cache/reasoning when known. No
total-task savings, quality noninferiority, automatic cross-family fallback,
parallel-tool completeness or expandable OpenCode chat UI is claimed.
````

