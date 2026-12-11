---
id: doc-375
title: Historical routing experiment - model-routing-lab - README.md
type: other
created_date: '2026-12-11T22:58:08Z'
updated_date: '2026-12-11T22:58:08Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `.scratch/model-routing-lab/README.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `513233c2e9186e1f69422c2f9809882651b778331bc29a02448ade923fdf466c`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# Model routing lab

Scratch Paseo plugin and bounded experiments, measured December 11, 2026. No deployment, commits, or changes to the default Paseo home.

## Prototype and validation

- **Models** sidebar screen with provider/workspace-compatible models, next-turn cost scenarios, domain ranks, dated catalog latency, and context headroom.
- **Code AI Decide** uses the configured `Code` profile. **Codex AI Decide** stays on Codex and requires Responses support. The Code profile inspected here also uses Codex; it is not an alias for Claude.
- **Saver / balanced / quality** change routing instructions, not enforced spend limits.
- Composer controls live in **Features**. **Use selected model** changes the native model picker without submitting the prompt.
- A **Models** conversation panel reads recent messages and available provider usage/context.

Live checks covered both sidebar buttons, the draft Features flow, and native model application. No coding agent was created or sent a task. The existing-conversation panel is registered and typechecked, but has not been exercised on a live conversation.

Desktop was checked at 1365 × 900 and narrow layout at 390 × 844: route buttons have 44px targets, no document-level horizontal overflow, and the host header remains visible after scrolling. Evidence: [desktop](results/desktop.png), [mobile](results/mobile.png), [mobile scrolled](results/mobile-bottom.png), [draft apply](results/draft-apply.png).

The native plugin is running on Paseo 0.19.2 in the isolated home. Scratch typecheck and **17 deterministic tests / 27 assertions** passed.

This is manual recommendation/apply, not automatic per-turn interception. The inspected `agent.turn.before` hook is observational and cannot safely implement per-turn model rewriting.

## Routing speed

Five repetitions per topology, rotated order, same final three-model GPT menu and migration follow-up:

| Topology | Payload bytes | Median | Range |
| --- | ---: | ---: | ---: |
| Compact, one call | 2,946 | 417 ms | 358–735 ms |
| Full metadata, one call | 59,507 | 1,270 ms | 1,067–1,958 ms |
| Difficulty + compact choice | 3,262 combined | 826 ms | 656–923 ms |

Compact was about 67% faster than full metadata and 50% faster than the two-call shape in this sample. Full metadata changed some selections, so equal routing quality was not established. The two-call shape adds difficulty classification but does **not** reproduce the old router's class pruning.

### Native plugin

Five live UI selections across Code/Codex, same rename prompt and Saver objective:

| Timing boundary | Median | Range |
| --- | ---: | ---: |
| Click through rendered result | 2,936 ms | 2,438–3,534 ms |
| Native plugin handler | 2,461 ms | 2,314–3,249 ms |
| Worker prepare | 713 ms | 698–970 ms |
| Worker `ai_decide` | 319 ms | 228–447 ms |

These medians describe different boundaries and must not be added as if they came from one request. UI time includes automation, rendering, and RPC. Handler time includes worker startup/imports, connection, routing, and shutdown.

Paseo's plugin boundary inspector traversed optional transitive gateway imports and failed on absent CSS/OpenTelemetry integrations. Prebundling then encountered a native `.node` import. The working plugin uses public `execCommand` to launch a Bun one-shot worker. The daemon runs under Node; Bun-hosted daemon compilation failed on `child.channel.ref`.

Startup dominates the current interaction. An owner-supported import boundary or managed warm worker, with catalog/provider caching and invalidation, is the next speed experiment. Subsecond end-to-end latency is a target, not a measured result.

## Spend and selection

**Saver did not reliably choose a cheap sufficient model.**

- The three-model GPT comparison menu selected Terra for a variable rename under all three objectives.
- The Anthropic comparison menu selected Sonnet under all three objectives.
- The real broader Codex menu selected Astra in all five timed Saver UI runs. Fifteen models were displayed; the cross-tier shortlist sent to the selector was smaller.
- An eight-call ablation moved candidate metadata from state into structured choice criteria, preserving instructions, prices, and shortlist. All six rename calls and both migration follow-ups still selected Astra. The UI retains the original payload.

The saved benchmark's `code-*-rename` labels mean **Anthropic comparison menu**, not the actual Code profile. They remain as recorded. These are choice observations, not quality scores.

### Gross cost scenarios

Catalog `2026-12-10T22:53:54.173657Z`, AWS standard USD. At 128,000 input + 2,048 output tokens:

| Model/cache | Short quote | Long quote |
| --- | ---: | ---: |
| Luna, cold | $0.013824 | $0.027135 |
| Terra, cold | $0.138240 | $0.271360 |
| Sol, cold | $0.276480 | $0.542720 |
| Sol, 90% input cache hit | $0.057600 | $0.104960 |

Cold Terra is 50% cheaper than cold Sol; cold Luna is 95% cheaper under those assumptions. **No quality equivalence or realized savings was measured.** Switching from warm Sol to cold Terra would increase estimated short-band cost from $0.05760 to $0.13824.

The catalog exposes short/long rates without a universal machine-readable band threshold, so both scenarios are shown. Router billing, cache writes/migration, retries, escalation, tool loops, and future reasoning inflation are excluded.

Next economic experiments should compare calibrated small menus with explicit turn-cost ceilings, quality-gated escalation, and cache-aware model retention. Each needs a matched task-quality baseline and complete task cost.

## Near the context window

Local sweeps reserve **2,048 output + 4,096 safety tokens**:

- Haiku's 200K context fails at 194K occupied.
- The tested GPT Luna/Terra/Sol records have 1.05M context but a smaller 922K **input** limit. At 920K occupied, input plus safety already fails.
- Sonnet/Opus's 1M records fit at 950K occupied, but fail at 994K with reserves.
- Smaller provider limits override larger catalog limits. Unknown windows fail closed; input/output caps are separate constraints.

Occupancy uses `contextWindowUsedTokens`, never cumulative billing `inputTokens`. Otherwise, up to 80 recent timeline entries plus the request provide only a visible-text lower bound; hidden instructions, tool state, and native attachments may be missing.

Existing-chat application requires provider occupancy and refreshes idle/context state before changing models. Stale prompt/objective results are rejected. Draft estimates remain lower bounds.

The selector receives up to 1,600 conversation tokens and 1,200 request tokens; hard compatibility uses occupancy rather than this excerpt. Long-history excerpts can omit critical early requirements.

**No million-token prompts were sent.** Sweeps establish local eligibility, not near-limit reasoning quality, actual compaction, cache retention, or long-input latency.

## Direct-generation smoke probes

One small `uniqueInOrder<T>` function request per model, no tools/agent loop:

| Model | First text | Total | Usage-based short quote |
| --- | ---: | ---: | ---: |
| Luna | 2,880 ms | 3,326 ms | $0.0000646 |
| Terra | 1,690 ms | 1,829 ms | $0.0001660 |
| Sol | 2,346 ms | 2,617 ms | $0.0003320 |
| Haiku 4.5 | 3,204 ms | 3,205 ms | $0.0005410 |
| Sonnet 4.6 | 1,114 ms | 1,526 ms | $0.0012630 |
| Opus 4.6 | 1,170 ms | 1,422 ms | $0.0011300 |

All finished with `stop`; some ignored no-markdown instructions. Output lengths differ. Luna reported 94 reasoning tokens despite the small answer. These individual observations are not a general model ranking.

No MLflow quality evaluation was run. Automatic selection needs MLflow-managed datasets/traces and native evaluation of correctness, task/tool completion, retries, total spend, and latency across representative conversations/context bands.

## Reproduce

From the repository root, with its corporate registry configuration:

```sh
bun install
bun install --cwd .scratch/model-routing-lab
bun install --cwd .scratch/model-routing-lab/plugin
bun node_modules/.bin/dbx auth profile
# Inspect the resolved result; do not assume DEFAULT.
export MODEL_ROUTING_PROFILE=<resolved-profile>
bun run --cwd .scratch/model-routing-lab typecheck
bun test ./.scratch/model-routing-lab/plugin/server
bun run --cwd .scratch/model-routing-lab serve
```

UI: `http://127.0.0.1:6779`. Use Direct connection and the private password in `.scratch/model-routing-lab/.paseo/browser-password`; never print or commit it. Relay is disabled. Trust this plugin only on the isolated host.

Open **Models**, or type a new-workspace request and open **Features**. Applying a recommendation does not submit.

From the lab directory with the resolved profile exported:

```sh
bun run bench             # up to 36 routing calls; recorded run used 26
bun run generation        # six direct-generation calls
bun scripts/criteria.ts   # eight routing calls
```

These make billable requests and overwrite corresponding results. Preserve old files before rerunning.

Reload or stop **only the scratch daemon**, from the repository root:

```sh
PASEO_PASSWORD="$(cat .scratch/model-routing-lab/.paseo/browser-password)" \
  node node_modules/@getpaseo/cli/dist/index.js \
  --home "$PWD/.scratch/model-routing-lab/.paseo" \
  plugin reload model-routing-lab --json

PASEO_PASSWORD="$(cat .scratch/model-routing-lab/.paseo/browser-password)" \
  node node_modules/@getpaseo/cli/dist/index.js \
  --home "$PWD/.scratch/model-routing-lab/.paseo" daemon stop
```

This is not standalone yet: it expects the scratch worker/environment, root Paseo dependencies, local credentials, and configured gateway.

## Evidence and reused owners

- [Topology, context sweeps, cache scenarios](results/benchmark.json)
- [UI timings](results/native-ui.json), [criteria ablation](results/criteria.json)
- [Generation text, usage, timings](results/generation.json)
- [Catalog](results/catalog-snapshot.json), [workspace check](results/availability.json)
- [Worker/provider intersection](results/worker-probe.json), [native status](results/plugin-status.json)

| Owner | Version | Responsibility |
| --- | --- | --- |
| Paseo plugin/client/protocol/CLI | 0.19.2 | Native UI/RPC, provider menu, timeline/usage, model application, daemon |
| `@dbx-tools/dbx-model-catalog` | 0.3.4 | Canonical schema/identities, prices, ranks, latency, accessibility |
| `@dbx-tools/appkit-model-gateway` | 0.11.53 | `invokeAiDecide`, context normalization, token counting |
| `@databricks/appkit` | 0.106.0 | Profile-bound workspace client |
| `@dbx-tools/auth`, model-protocol | 0.11.53 | Auth and direct model transport |
| `ai` | 7.0.183 | Streaming generation and usage |

Local code owns experiment policy and UI, not competing catalog/auth/model protocols. Native inspection and Bun daemon behavior remain packaging limitations.
````

