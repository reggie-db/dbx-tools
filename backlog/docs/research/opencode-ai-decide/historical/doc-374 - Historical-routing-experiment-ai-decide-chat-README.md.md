---
id: doc-374
title: Historical routing experiment - ai-decide-chat - README.md
type: other
created_date: '2026-12-11T22:58:06Z'
updated_date: '2026-12-11T22:58:07Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/ai-decide-chat/README.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `87843eb8b9a002bf9e8ba0e3e67e855e43ac25e7f022438ac5293e0e75f6cbf3`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Workspace-scoped AI Decide provider

The standalone chat UI has been removed. The installed plugin now provides a
native Paseo chat in the **AI Decide test** workspace on the MacBook host
`srv_A53a6d3tyIRT` (`/Users/reggie.pierce/.lakebrain-client`).

- Workspace: `wks_beaca6f1fffc017e`
- Agent: `72b2f7a0-0821-46f0-a633-a6073c161365`
- Provider: `ai-decide-test`
- Source: `plugin/`; local installation values: `plugin/server/installation.json`

The server-only plugin registers a provider and two scope guards. Both the exact
workspace ID and the canonical working directory must match. Built-in providers
and other workspaces are not rewritten. The working directory is a starting
directory, **not a file-access sandbox**. The native Claude Agent SDK owns files,
shell, tools, MCP discovery, session history, context compaction and execution.
User/project/local settings and configured MCPs are inherited, including MCPs
attached by Paseo. No plugin tool allowlist, MCP exclusions, command sandbox,
turn budget, output cap, or generation timeout is added. The requested mode is
full access; OS permissions and managed policy still take precedence.

Databricks `ai_decide` runs before each submitted turn using the catalog and
recent conversation context. Native Claude requires tool-capable Anthropic
models, so this provider only offers compatible accessible catalog candidates;
it cannot execute GPT in the Claude harness. The actual model is reported back
to Paseo, and decision/confidence/latency appear in the normal timeline/footer.
Routing objectives are available through the provider's native composer control.
No global default provider or model is changed.

Each `ai_decide` event uses Paseo's built-in expandable tool row. Its collapsed
summary shows the model, routing latency and confidence. Expand it for preparation
and total routing time, any returned explanation, shortlist/exclusions, dated
catalog metadata, context estimates, and the complete HTTP request/response.
When the turn ends, the same row gains elapsed time, reported tokens and catalog
cost estimates. Confidence is service-reported, not measured accuracy.

This is currently a custom Claude provider, not a transparent hook on the
built-in Claude or Codex provider. In installed Paseo 0.19.2,
`agent.turn.before` has `waits: false` and is emitted from the turn-start event;
it cannot await routing before execution. Transparent routing on ordinary
providers needs an awaited pre-prompt extension. Switching between Claude and
Codex also changes runtimes and cannot silently preserve all session state.

Auth uses `@dbx-tools/auth` with the explicitly resolved `DEFAULT` profile.
Claude's documented `apiKeyHelper` asks that owner for credentials and refresh;
no token cache, HTTP model gateway, or generated dependency patch is introduced.
The plugin uses a private Bun process because Paseo's compiler rejects a
transitive declaration in the auth package. Prompts and native execution now run
in that process; the older auth-only helper applies only to the archived demo.

## Observe the test

Full JSONL events are written to `events/YYYY-MM-DD.jsonl`, with directory mode
0700 and file mode 0600. `events/` is git-ignored. Each record includes timestamp,
run ID, sequence, kind and complete payload. Kinds include:

- `paseo.input` / `paseo.output`: provider requests and emitted native timeline/state
- `routing.event`: shortlist, full routing payload, raw response and measurements
- `native.event`: all SDK events, including partial messages, tools/results and usage
- `native.error` / `transport.error`: failures

Environment/header containers and common credential fields are redacted.
Known auth values and bearer strings are also scrubbed. **Prompts, tool output,
file contents and other potentially sensitive task data remain in this private
test log.** This is debugging instrumentation, not a general secret detector.

```sh
tail -f .scratch/ai-decide-chat/events/$(date -u +%F).jsonl
```

Native session IDs are persisted through Paseo and resumed by the SDK. Basic
transcript text is replayed on refresh. This experimental provider does not yet
implement all built-in-provider features such as steering, rewind, child-session
tabs or rich historical tool replay. It does not disable those tools in Claude.
Native background work prevents automatic idle runtime cleanup.

## Earlier text-chat experiment (archived)

A scratch Paseo screen for observing Databricks model selection across chat turns.
It calls Databricks `ai_decide` and the selected model's HTTP endpoint directly.
It does not use a model gateway, AppKit, the AI SDK, or `model-protocol`.

## Try it

The isolated preview runs at `http://127.0.0.1:6780`. Open **AI Decide chat** in
the sidebar. If a connection is needed, use Direct connection with host
`127.0.0.1`, port `6780`, and the password stored in `.paseo/browser-password`
inside this directory. Do not print or commit that file. Allow this local
plugin only on the scratch host.

Controls: Saver, Balanced, Quality, Fast; Send, Stop, and New chat.
Each turn shows the selected endpoint, returned confidence, any returned
explanation, routing/answer latency, reported tokens, and catalog cost estimates.
Decision details include the shortlist, dated metadata, raw service response,
and expandable payload/exclusions.

From the repository root:

```sh
bun install --cwd .scratch/ai-decide-chat --frozen-lockfile
MODEL_ROUTING_PROFILE="$(bun node_modules/.bin/dbx auth profile)" \
  bun run --cwd .scratch/ai-decide-chat serve
```

The last profile resolved explicitly during this run was `DEFAULT`. The script
requires an explicit resolved profile; it does not select a CLI default itself.
Authenticate that profile outside the chat if necessary.

The launcher uses the repository's Paseo CLI, Node for the daemon, a separate
`.paseo` home, and a loopback-only listener. Relay is disabled. It leaves the
older experiment on port 6779 and other Paseo daemons unchanged.

## Request path

1. Warm authentication and the catalog at plugin load. This makes no
   `ai_decide` or generation request.
2. Read `@dbx-tools/dbx-model-catalog/browser`, requiring current workspace
   availability and an accessible endpoint.
3. Filter unsupported protocols, unknown windows, and incompatible
   context/input/output limits. No difficulty classification removes tiers.
4. Build a maximum-eight shortlist: current model, cheap options across
   publishers, leading and runner-up agent/webdev ranks, measured fast option,
   and large context option, deduplicated and bounded.
5. POST once to `/api/2.0/ai-functions/ai-decide`, version `1.0`.
6. Publish the decision before starting generation.
7. POST the full submitted conversation to the chosen endpoint. OpenAI
   Responses-capable models use `/serving-endpoints/responses`; Anthropic uses
   `/serving-endpoints/{endpoint}/invocations`.

The catalog projection includes descriptions, actual AWS/USD standard rates,
cache prices, separate domain ranks/dates/reasoning variants, limits, and dated
latency measurements. It also includes current model, relevant conversation
excerpts, objective, failure consequences, and explicit unknown cache behavior.
Rank sources and statistical intervals are omitted from this compact projection;
the catalog remains their owner.

### Auth packaging limitation

Paseo 0.19.2 rejects a transitive `bun:sqlite` type declaration reached through
the browser-auth exports of `@dbx-tools/auth` 0.11.53. The unchanged auth package
therefore runs in **one warm auth-only Bun helper**, connected by private stdio.
The helper receives no prompts and makes no routing/generation calls. It returns
fresh owner-managed auth headers to the native server. It is not a per-turn chat
worker or an HTTP gateway, and this lab adds no token cache or refresh policy.

Native plugin compilation and registration were tested successfully. The import
audit found no AppKit, model-gateway, model-protocol, or AI SDK input in either
the native server bundle or the auth helper build.

## Measurements, December 11, 2026

These are small, sequential local smoke/probe runs, not a quality evaluation or
an SLA. Endpoint availability limits which models are eligible. This profile's
live routed runs used Claude models; the GPT Responses branch was tested with
deterministic fixtures, not a live accessible GPT endpoint.

| Boundary | Observation |
| --- | --- |
| Final direct routing-only probe, 11 decisions | 711 ms median; 630–886 ms range |
| Warm service preparation in those probes | approximately 0–2 ms |
| Cold preparation in that probe | 4,363 ms, including auth/catalog setup |
| Three-turn direct generation smoke | 3,300 ms cold, then 1,166 and 2,508 ms wall time |
| Prewarmed native desktop Send to visible answer | 3,279 ms first turn; 1,843 ms follow-up |
| Native mobile Send to visible answer | 1,863 ms; 3,163 ms follow-up after Stop |
| Native before prewarming was added | one first answer took 7,183 ms to become visible |

Routing-only durations include auth-header acquisition, HTTP transfer, JSON
validation, and local parsing. Native visible-answer times include Paseo delivery
and browser rendering; they are not interchangeable with HTTP durations.
Prewarming moves setup to plugin startup rather than eliminating that work.
Runs were not randomized or controlled for network, cache, or endpoint load.

### Selection observations

- The same rename request twice under each of four objectives selected Haiku 5.5.
  Returned confidence differed by objective: Saver 0.88, Balanced 0.54, Quality
  0.35, Fast 0.72. This is service confidence, not measured answer accuracy.
- A production-billing migration follow-up under Saver selected Sonnet 5.5,
  confidence 0.36. The earlier shortlist without the domain runner-up had
  selected Haiku for that request. This is an uncontrolled payload/shortlist
  comparison, not proof of better answers.
- No tested raw decision response included an explanation. The UI displays
  genuine returned explanation fields only; it does not invent a rationale.
- Multi-turn smoke and native UI checks recalled the earlier codeword.

### Context behavior

The display count is a visible UTF-8 bytes/4 heuristic. Eligibility instead uses
a conservative UTF-8-byte ceiling plus per-message allowance, an output reserve,
and a 4,096-token safety reserve. Neither is provider-reported occupancy.

In the crossing probe, the display estimate was 49,208 tokens and the
conservative ceiling was 198,558. Adding 1,024 output and 4,096 safety exceeded
200,000, reducing eligible supported endpoints from 12 to 9. Haiku 5.5's larger
window remained eligible. This verifies the local guard, not actual long-context
quality or provider tokenization. A deterministic test covers the exact boundary
and one-token-over case.

Routing excerpts retain initial and recent messages, are bounded, and report
omissions/truncation. Generation receives all successful submitted turns. There
is no automatic summarization, compaction, or silent history trimming. The UI
currently caps requests at 200,000 characters, 32,000 per message, and 40 prior
completed turns. This is too small to explore a full million-token window.

### Cost and quality limits

Cost estimates use returned input/output usage when present and catalog rates.
Short/long bands remain separate scenarios; no universal cutoff is assumed.
Missing prices or usage stay unknown. Cache read/write rates are distinct;
unreported cache usage is priced as an uncached scenario. Router fees, discounts,
and billed totals are unknown.

The three-generation smoke's estimated short-band costs were $0.0000123,
$0.0000150, and $0.0001205; corresponding long-band scenarios were $0.0000615,
$0.0000750, and $0.0006025. These are not invoices or realized savings. No
same-task strong-model baseline, independent quality judge, cache experiment,
or answer-quality equivalence measurement was performed.

## Cancellation and replay

Stop releases the native subscription and aborts HTTP work; a provider may
already have accepted and billed work. There are no automatic inference retries.
Failed, canceled, empty, or incomplete answers are excluded from later history.

The native server reserves request IDs before work, rejects concurrent
duplicates or changed content, and replays completed/error receipts without
calling models again. The cache holds up to 100 receipts per plugin process.
Requests created before the current plugin process started are rejected rather
than automatically rerun after reload. This is bounded experiment protection,
not durable exactly-once billing infrastructure.

The chat is text-only, nonstreaming, and cannot execute coding tools, browse, or
modify files. This is not a Codex/Claude provider interceptor.

## Validation and evidence

```sh
bun run --cwd .scratch/ai-decide-chat typecheck
bun test --cwd .scratch/ai-decide-chat plugin/server
MODEL_ROUTING_PROFILE="<resolved profile>" bun run --cwd .scratch/ai-decide-chat smoke
MODEL_ROUTING_PROFILE="<resolved profile>" bun run --cwd .scratch/ai-decide-chat probe
```

`smoke` makes three routing and three generation calls. `probe` makes eleven
routing calls and aborts before generation. They overwrite their result files.
Both require working local auth and may incur charges.

Evidence:

- `results/probe.json`: final payloads, real choices/confidences and context guards.
- `results/probe-baseline.json`: earlier shortlist/projection, retained separately.
- `results/smoke.json`: final three-turn answers, usage, timings, estimated costs.
- `results/native-ui.json`: native timing boundaries and observed behavior.
- `results/desktop.png`, `results/mobile.png`: final desktop and narrow layouts.
- `results/plugin-status.json`: native running status.
- `results/import-audit.json`: active build input audit.

The focused suite covers transport envelopes, malformed/out-of-menu decisions,
missing confidence/explanations, prices and cache arithmetic, context/output
guards, excerpts, full inference history, cancellation, and replay protection.
Correctness tests use deterministic signals/promises, not timing thresholds.
Live checks covered decision-before-answer, full-conversation recall, Stop,
canceled-history exclusion in the actual next routing payload, expandable raw
payload, oversized-input rejection, New chat, and desktop/mobile layout.

No shared-daemon changes, commits, deployments, or edits to the older
`model-routing-lab` prototype were made for this implementation.
````

