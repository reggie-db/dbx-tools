---
id: doc-385
title: DBX Code and shared AI Decide - current handoff
type: guide
created_date: '2026-12-11T22:58:21Z'
updated_date: '2026-12-23T18:08:48Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - handoff
---
# DBX Code and shared AI Decide routing handoff

## Current authority and scope

Recorded December 11, 2026. This document and the accepted decision override conflicting historical scope or rollout instructions in the imported evidence. TASK-89.1 is implemented and validated in dbx-tools. `@dbx-tools/model` now owns the shared AI Decide v2 schemas, transport, eligibility, cross-tier shortlist, objectives, validated model/effort/route choices, and decision metadata. The gateway and Mastra consume that implementation, and the obsolete two-call complexity classification and model-class pruning paths are removed. TASK-89.2 is implemented and validated locally: `dbx code` lazily launches pinned OpenCode with the reusable native plugin, standalone mode by default, the full supported Databricks model list, and the five AI Decide selectors. TASK-89.3 and TASK-89.4 remain pending. This handoff does not claim that `@dbx-tools/code` is published or released.

## Authorized architecture

- `@dbx-tools/model` owns framework-independent AI Decide selection: direct GA v2 REST contracts and transport, the disposable catalog projection, hard eligibility, newest-first family, capability-class, and route collapsing, catalog-statistic representative selection, objectives, validated model, effort, and route choices, switching guidance, and decision metadata. The full supported Databricks model list remains available to ordinary consumers and OpenCode discovery. Reuse the repository's existing `model`, `shared-model`, `shared-model-gateway`, `auth`, and `auth-fetch` owners instead of duplicating schemas, price algorithms, credential lifecycle, or HTTP auth.
- `@dbx-tools/code` owns the standalone coding capability: the reusable native OpenCode plugin and Databricks configuration. Consolidated CLI orchestration lives in `packages/js/cli/dbx-tools/src/code`. `dbx code` runs pinned OpenCode through Bun native package acquisition and cache without adding OpenCode to the ordinary CLI dependency graph.
- The pinned runtime is acquired only when `dbx code` runs, through `bun x --trust` and the configured corporate registry. Bun owns caching and concurrent acquisition. dbx-tools does not maintain a custom install directory, lock, activation, rollback, update, or executable lifecycle. Top-level dbx help and unrelated commands do not acquire OpenCode, and no detached service or public-registry workaround is introduced.
- Lakebrain only consumes the published integration and configures Paseo's native OpenCode provider. Prefer an isolated derived `DBX Lakebrain` entry extending `opencode`; regular OpenCode, Codex and Claude stay untouched. The integration itself must work without Paseo or Lakebrain.
- All OpenCode model inference goes directly to Databricks Unified Responses through OpenCode's existing Responses driver. AI Decide is a separate direct Databricks REST selection request. No model-gateway process, inference proxy, custom agent transport, permission sandbox or tool/MCP restriction is introduced for OpenCode.

## User-approved selector modes

The five public OpenCode selectors are Auto (AI Decide), Prophet (Maximum), Elite (Advanced), Jackal (Fast), and Grunt (Economy). Preserve the user's exact descriptions and one source of truth for their metadata. [Selector specification and task examples](doc-386 - OpenCode-AI-Decide-selector-modes-and-task-examples.md) supersedes the prototype names. Select only supported model/reasoning-effort/route combinations; mode labels do not add permission restrictions or override native compaction settings.

## Replacement policy

Replace the gateway's current AI Decide implementation with the shared selector and update all in-repository callers, schemas, tests and generated exports/docs in the same change. Remove obsolete two-stage difficulty/capability-class pruning, cost-score-only projection, collapsed best-rank projection and duplicate routing implementations. Do not retain a legacy routing mode, compatibility branch, dual-router execution, opt-in migration, or rollout/comparison gate solely to preserve the old behavior. One routing decision must not accidentally cause old-plus-new AI Decide calls.

This targets the existing AI Decide implementation. The separate Databricks `smart-router` service and established rate-limit-chain/cooldown owner are related existing features, not automatically authorized for removal. Review TASK-2's recorded event/fallback contracts before touching those boundaries; reuse them rather than rebuilding fallback. Legitimate user objectives and routing frequencies remain configurable.

## Current prototype and exact recovery point

The working scratch standalone implementation was partially promoted to `/Users/reggie.pierce/Projects/dbx-lakebrain/packages/opencode` before this handoff. Its source, tests, scripts, README and manifests are captured below. Earlier files under `.scratch/ai-decide-chat/opencode` now mostly forward to that owner; raw measurement JSON remains under that historical path.

Promotion is incomplete: the new package manifest contains a `./configuration` export for a file not yet created, and client/root dependency changes have not been installed or validated. The earlier 17-test/89-assertion standalone and 47-test/201-assertion combined results predate that move; do not report the current root package as verified. No new Paseo configuration was installed/reloaded and no app was launched for the promotion. Snapshots are archival input, not a package to publish unchanged. Re-home the logic under Projen's owners and delete superseded active implementations when adopting it; do not ship snapshot docs as runtime source.

Installed research authority: OpenCode/plugin SDK 2.4.5, pinned upstream commit `891bb1ba27226896e237752663fa4d9e5067ed1d`; auth/shared-core 0.11.53 and model-catalog 0.3.4. dbx-tools' current local source observed 0.11.59, so use current public owners, not frozen copied dependency manifests. Recheck installed APIs when execution starts; do not repeat already-completed broad research without a concrete version delta or unresolved failure.

## Verified findings to carry forward

- Awaited `experimental.model.resolve` runs before request/history conversion and resolved context-limit checks, within one provider. Public APIs expose session context separately. Each primary step/retry can resolve, with distinct auxiliary operation kinds. Native child sessions resolve independently.
- Tool snapshots are selected before final resolution. Generic cross-family Auto keeps native edit/write; family-restricted `auto-gpt` uses GPT-like tool policy. No source patch was needed. Preserve this limitation rather than claiming perfect per-family editing optimization.
- The measured prototype registered one logical `databricks` provider with real models and earlier generic/family-specific policies. The user has now specified the public selector set: **Auto / AI Decide**, **Prophet / Maximum**, **Elite / Advanced**, **Jackal / Fast**, and **Grunt / Economy**. Those names replace the prototype selectors; the linked selector specification contains exact descriptions, task examples and validated model/effort/route semantics. Real selections bypass routing. Adaptive mode selects at clean user-turn boundaries and retains affinity through tool loops; session/turn/step modes are available.
- Direct AI Decide v2 endpoint `/api/2.0/ai-functions/ai-decide` uses typed state parts and a 32 KiB combined state/questions budget. Choice descriptions matter. Reported confidence is not winning probability; no explanation was returned in the measured final calls. Do not fabricate rationale.
- Native inference uses `@opencode/ai/providers/openai-compatible/responses` and catalog `system.ai.*` aliases at `/ai-gateway/mlflow/v1/responses`. Default native stateless full history and proof filtering already handle tested portability. Do not introduce a custom history store/sanitizer without a demonstrated failure or assume cross-model response IDs/opaque compaction portability.
- Ten strengthened direct GPT/Claude protocol requests passed explicit status/completion/tool-argument/text assertions. Native GPT ran pwd once; switching to Claude reused the completed tool result without re-execution. A model-unspecified new session used workspace Auto at inference; session creation need not store the default model.
- AI Decide descriptive-criteria calls: n=8, median 246.2 ms, range 229.9-293.9 ms. Rename selected Haiku; ledger migration/architecture selected Sonnet; long log summary selected Luna. These are selection/latency observations, not quality or spend proof.
- Native GPT repeat/switch-back reported 55,808 cache-read tokens. Claude repeated native requests reported zero. One bounded warming trial added 56,627 writes, no extra reads, and changed tools prefix. Keep native warming disabled initially; no periodic traffic is installed.
- Native portable summary compaction is the owner. Nano summaries lost four exact engineering-state literals twice; Sonnet and Opus each passed one accelerated foreground trial. Threshold-turn times were 5.88 s and 67.62 s; native summary cost estimates $0.160838 and $0.322140. These include the resumed turn, are not isolated summary latency, and are not a near-provider-limit or sustained-fidelity certification. Native `agents.compaction.model` is the single source of truth; never hardcode those measured model names in the registry.
- One GPT-parent/Claude-native-explore-child sequence passed, followed by parent continuation. Broad MCP schemas, concurrency and Paseo child display are not verified.
- Current headers are refreshed at model.request and final HTTP transport after endpoint/method/model guards. In 2.4.5 no bootstrap key failed Missing auth credential; apiKey:false failed discovery schema parsing. A non-secret bootstrap marker worked. Never store real tokens in discoverable model settings or restore a token-bearing workaround.

## Required behavior and unresolved engineering checks

Retain full ordinary native OpenCode tools, files, shell, configured MCPs, permissions, history, agent instructions, subagents and compaction. No new allowlist, sandbox, hidden truncation, turn cap or toy chat interface. Native/OS policy still applies. Context estimates are routing heuristics, not provider occupancy; enforce input/output/context separately and let native resolved-limit compaction perform authoritative preflight. Unknown or ineligible router choices fail closed. No routing recursion.

Use safe native retries and the existing shared cooldown/fallback owner where applicable. Do not replay partially streamed operations or repeat completed tools/external side effects. Preserve completed call IDs/results and original stored native data; do not fabricate or globally delete reasoning items. Pending coverage includes parallel calls, images, structured output, reasoning variants, cancellation, full MCP schema/count support, sustained/repeated/background summary fidelity, mixed-session restart and concurrent children.

Structured metadata logs should distinguish router preparation, router HTTP latency, first generated token, first byte, inference total, per-step tokens, reasoning, cache reads/writes, context and compaction. Unknown metrics stay unknown; catalog estimates are not bills. Credentials are never logged. Full-content JSONL tracing remains an explicit local opt-in (0700 directory/0600 files); private raw conversation/event logs are deliberately not imported. Seek a native expandable disclosure for decision/returned confidence/rationale/latency if supported; otherwise document the file event fallback. No custom chat UI or injected diagnostics in model history.

## Out of scope for this backlog initiative

No new native-harness, old-versus-new-router, routing-quality/noninferiority, spend-savings or cache-warming comparison campaign; no comparison task or release gate. Historical comparisons/ablations are retained solely as evidence. Ordinary regression, protocol, lifecycle and safety verification remain required. Do not revive the superseded custom Claude/Paseo provider or standalone chat interface. No deployment, release, running-service restart or app launch is authorized by this handoff.

## Navigation and provenance

The original agent handoff, research notes, per-source cards, exact source captures, successful and failed measurement JSON, prototype source/tests/scripts and earlier experiment findings are imported as native Backlog documents. Their historical claims and instructions are not current scope. Local links inside an exact fenced capture are archival; use the manifest below to find each new repository-local record. Source hashes are recorded before import; captures must not be interpreted as a fresh experiment or upstream certification.

### Accepted decision

[decision-1](../../../decisions/decision-1 - Share-AI-Decide-routing-and-ship-a-lazy-native-OpenCode-capability.md)

### Source manifest

Links in this table resolve relative to this document and point to native Backlog records. Each record contains its exact source capture; no external Lakebrain checkout is required to recover the research or prototype.

| Original Lakebrain-relative source | Imported Backlog document | Bytes | SHA-256 |
|---|---|---:|---|
| `docs/research/opencode-databricks-routing/compatibility.md` | [doc-291](notes/doc-291 - OpenCode-AI-Decide-compatibility.md.md) | 9659 | `13119d3f484ca47947bdb9dbb1a7b2812b5e98d50f35ac1e6348b8ba4f6ec004` |
| `docs/research/opencode-databricks-routing/counter-evidence.md` | [doc-292](notes/doc-292 - OpenCode-AI-Decide-counter-evidence.md.md) | 4129 | `5ac62575ae545837a11eb573eaef561925ce26c9af5bb6b1271bdfa693d99324` |
| `docs/research/opencode-databricks-routing/evidence-matrix.md` | [doc-293](notes/doc-293 - OpenCode-AI-Decide-evidence-matrix.md.md) | 4298 | `acadaccb8d274ef748b2a2d3a938de387ff0fdac12b9364138f18c2e64113c09` |
| `docs/research/opencode-databricks-routing/hypotheses.md` | [doc-294](notes/doc-294 - OpenCode-AI-Decide-hypotheses.md.md) | 3090 | `60a3f47c779627ef0021d159f67aabf5036441c5c3632771e808540bb0231861` |
| `docs/research/opencode-databricks-routing/index.md` | [doc-295](notes/doc-295 - OpenCode-AI-Decide-index.md.md) | 1746 | `4f3b623a386d193a9b8dbc5470b64fd87470890396a72208f0da2f5ce3cf1021` |
| `docs/research/opencode-databricks-routing/log.md` | [doc-296](notes/doc-296 - OpenCode-AI-Decide-log.md.md) | 3340 | `e7edea67863d124545f3b0bf185bb85ebd96ca5d43fd6fb48e7fb7777cafedc7` |
| `docs/research/opencode-databricks-routing/plan.md` | [doc-297](notes/doc-297 - OpenCode-AI-Decide-plan.md.md) | 4989 | `a08560700638605499454af95b791259890779470233cabd3599693612a0094d` |
| `docs/research/opencode-databricks-routing/prior-findings.md` | [doc-298](notes/doc-298 - OpenCode-AI-Decide-prior-findings.md.md) | 3124 | `4cf2bf32a452656591138f23cc8c84e2f76030e70121d1ea22d7b1ccfbd510da` |
| `docs/research/opencode-databricks-routing/refresh-targets.md` | [doc-299](notes/doc-299 - OpenCode-AI-Decide-refresh-targets.md.md) | 2630 | `43caa49754c3f3834e66ef5a0dc3aaaa2afd105fe3de18417f4d9549d9cf3bfc` |
| `docs/research/opencode-databricks-routing/sources/aisdk-native.md` | [doc-300](sources/doc-300 - OpenCode-AI-Decide-sources-aisdk-native.md.md) | 870 | `2a1e5f26cde6807d8843bea602938d2c9ba4c06f2aa0bea6ee03983f20cee95d` |
| `docs/research/opencode-databricks-routing/sources/credential-settings.md` | [doc-301](sources/doc-301 - OpenCode-AI-Decide-sources-credential-settings.md.md) | 905 | `6c585ead49938c303cf321fb1581f8d5b2063a26c72013d59b77c0fbb76c3598` |
| `docs/research/opencode-databricks-routing/sources/databricks-ai-decide.md` | [doc-302](sources/doc-302 - OpenCode-AI-Decide-sources-databricks-ai-decide.md.md) | 1104 | `3b201d8105286dd5910735882029a3b4ce3b443cb37fe5d6728c0b2a552920bf` |
| `docs/research/opencode-databricks-routing/sources/databricks-open-responses.md` | [doc-303](sources/doc-303 - OpenCode-AI-Decide-sources-databricks-open-responses.md.md) | 1108 | `3ffddcf0aa4d58d9fe2fd138043ba7776000be9881a8a108ee579d148383d662` |
| `docs/research/opencode-databricks-routing/sources/databricks-opencode.md` | [doc-304](sources/doc-304 - OpenCode-AI-Decide-sources-databricks-opencode.md.md) | 1010 | `b31b1b8ca74332ed5dea1aafb08d75c99d488c49c5859ef8711df9ab4738629a` |
| `docs/research/opencode-databricks-routing/sources/databricks-query-services.md` | [doc-305](sources/doc-305 - OpenCode-AI-Decide-sources-databricks-query-services.md.md) | 992 | `88cbe1adaeb04a7771940cb61f6885c44127c29d4ab0bf08a00b2e6aa1716421` |
| `docs/research/opencode-databricks-routing/sources/installed-packages.md` | [doc-306](sources/doc-306 - OpenCode-AI-Decide-sources-installed-packages.md.md) | 1953 | `4609e60e03c20e98e8107c4ce93ac67f1b1e86452f938f3ca9bd17cbeeec1cd6` |
| `docs/research/opencode-databricks-routing/sources/live-measurements.md` | [doc-307](sources/doc-307 - OpenCode-AI-Decide-sources-live-measurements.md.md) | 12267 | `e09ce9825b3b390d3b53b9691abd99c8ef25b30e452e577688362ff16be0f8f0` |
| `docs/research/opencode-databricks-routing/sources/model-resolver.md` | [doc-308](sources/doc-308 - OpenCode-AI-Decide-sources-model-resolver.md.md) | 1024 | `69c03777cf931e8e55646a97ee8fa75cfedf0f15fc4e31b6de59c89998218680` |
| `docs/research/opencode-databricks-routing/sources/model-snapshot.md` | [doc-309](sources/doc-309 - OpenCode-AI-Decide-sources-model-snapshot.md.md) | 840 | `ecd518a521534059e33135d67746381f06e89c2426f5e714ac210e1fb71a5b25` |
| `docs/research/opencode-databricks-routing/sources/opencode-config.md` | [doc-310](sources/doc-310 - OpenCode-AI-Decide-sources-opencode-config.md.md) | 1035 | `75bb634a9883048336308bd604eb23e014c4a1276db593605db108a2789bb97d` |
| `docs/research/opencode-databricks-routing/sources/opencode-databricks.md` | [doc-311](sources/doc-311 - OpenCode-AI-Decide-sources-opencode-databricks.md.md) | 1114 | `aeb0f6517cc69718e180054af67675df9df695e630bbaaea54a38b311015f928` |
| `docs/research/opencode-databricks-routing/sources/opencode-providers.md` | [doc-312](sources/doc-312 - OpenCode-AI-Decide-sources-opencode-providers.md.md) | 1045 | `8f4b1ce2b628c95fe155fc00a65e0392667ba58e57e5f61fe5dee7f324bfafc2` |
| `docs/research/opencode-databricks-routing/sources/opencode-warming-config.md` | [doc-313](sources/doc-313 - OpenCode-AI-Decide-sources-opencode-warming-config.md.md) | 1039 | `315d6f0a63998fbe6b60843f42531e732ce4db78f1c3d82d4e4e90596e15e8e9` |
| `docs/research/opencode-databricks-routing/sources/opencode-warming.md` | [doc-314](sources/doc-314 - OpenCode-AI-Decide-sources-opencode-warming.md.md) | 1061 | `06fbeb41190c844583834997917cade05d4bba7e8574cb9ee44cc6f00a42f016` |
| `docs/research/opencode-databricks-routing/sources/provider.md` | [doc-315](sources/doc-315 - OpenCode-AI-Decide-sources-provider.md.md) | 1020 | `7ca68b45cb5cb870d6ed78414f440cf2cd975f2dd4e18402105a9c0af476fd6a` |
| `docs/research/opencode-databricks-routing/sources/raw/aisdk-native.ts` | [doc-316](sources/raw/doc-316 - OpenCode-AI-Decide-sources-raw-aisdk-native.ts.md) | 18423 | `1012face4b8445ec6764514f64a93ae3a933abbf75f315170db5a99029fc7b25` |
| `docs/research/opencode-databricks-routing/sources/raw/credential-settings.ts` | [doc-317](sources/raw/doc-317 - OpenCode-AI-Decide-sources-raw-credential-settings.ts.md) | 3261 | `0062bec74d4f9a008c8a916c7e2ad0f6c3581e1b8959803f9d6cf0516a2c8c26` |
| `docs/research/opencode-databricks-routing/sources/raw/databricks-ai-decide.md` | [doc-318](sources/raw/doc-318 - OpenCode-AI-Decide-sources-raw-databricks-ai-decide.md.md) | 18367 | `59e4d8297888d6eec1b42c6b3651d703004e8fd296a0febc3ccf4088bd340f05` |
| `docs/research/opencode-databricks-routing/sources/raw/databricks-open-responses.html` | [doc-319](sources/raw/doc-319 - OpenCode-AI-Decide-sources-raw-databricks-open-responses.html.md) | 42533 | `ef4ca9599230285fb3fd045ccbc01fc55ede3f7362d629ddf683b2e115426877` |
| `docs/research/opencode-databricks-routing/sources/raw/databricks-open-responses.md` | [doc-320](sources/raw/doc-320 - OpenCode-AI-Decide-sources-raw-databricks-open-responses.md.md) | 8877 | `03239195df7441a55ba564e684ce9236103673de8c23e63e354d2b3c975da97f` |
| `docs/research/opencode-databricks-routing/sources/raw/databricks-opencode.md` | [doc-321](sources/raw/doc-321 - OpenCode-AI-Decide-sources-raw-databricks-opencode.md.md) | 6039 | `ad74c558f99348c5ee63fb219833049a6094a7442871111d9799c67b0a929c2c` |
| `docs/research/opencode-databricks-routing/sources/raw/databricks-query-services.md` | [doc-322](sources/raw/doc-322 - OpenCode-AI-Decide-sources-raw-databricks-query-services.md.md) | 10959 | `3e78fcbacde30ce63cbabc39fcf810bce30b0656cf48d83b990f0e3809d0c36f` |
| `docs/research/opencode-databricks-routing/sources/raw/model-resolver.ts` | [doc-323](sources/raw/doc-323 - OpenCode-AI-Decide-sources-raw-model-resolver.ts.md) | 27633 | `2def2cb674750e7c108ba1f8517c8898a7ade7ca32b5387a204c04181a574c95` |
| `docs/research/opencode-databricks-routing/sources/raw/model.ts` | [doc-324](sources/raw/doc-324 - OpenCode-AI-Decide-sources-raw-model.ts.md) | 16890 | `74f95440a3e4e24379f19d4d8ea7447a8bfad26a98da09c2258cd771acea0f3d` |
| `docs/research/opencode-databricks-routing/sources/raw/opencode-config.ts` | [doc-325](sources/raw/doc-325 - OpenCode-AI-Decide-sources-raw-opencode-config.ts.md) | 30229 | `300746d4f376d7865fc70c9d91e3f373185e3815c08ba8a9846a693a0abf7cf1` |
| `docs/research/opencode-databricks-routing/sources/raw/opencode-databricks.ts` | [doc-326](sources/raw/doc-326 - OpenCode-AI-Decide-sources-raw-opencode-databricks.ts.md) | 1503 | `888e05f64afd06274f62d34377da96680f9f38a1b322a115a57080abe1b1268d` |
| `docs/research/opencode-databricks-routing/sources/raw/opencode-providers.mdx` | [doc-327](sources/raw/doc-327 - OpenCode-AI-Decide-sources-raw-opencode-providers.mdx.md) | 24557 | `efdd5fd64416becba8dab58de2e6564e8bfb0b6002f6e5817b2f77812f881e06` |
| `docs/research/opencode-databricks-routing/sources/raw/opencode-warming-config.ts` | [doc-328](sources/raw/doc-328 - OpenCode-AI-Decide-sources-raw-opencode-warming-config.ts.md) | 819 | `2c20ee117f5e7fbd6cb973299386808143a180155f0010c7d70f9f56c0462827` |
| `docs/research/opencode-databricks-routing/sources/raw/opencode-warming.ts` | [doc-329](sources/raw/doc-329 - OpenCode-AI-Decide-sources-raw-opencode-warming.ts.md) | 10931 | `d71ac4e88c908c233e5d0b8390a0966e56521ca65104fd860ba26b312c3fd802` |
| `docs/research/opencode-databricks-routing/sources/raw/provider.ts` | [doc-330](sources/raw/doc-330 - OpenCode-AI-Decide-sources-raw-provider.ts.md) | 28559 | `2f3d5a18fb77b16e472ce46d1799d7de2da23318116c4376dc0b316458e9e4a0` |
| `docs/research/opencode-databricks-routing/sources/raw/session-compaction-background.ts` | [doc-331](sources/raw/doc-331 - OpenCode-AI-Decide-sources-raw-session-compaction-background.ts.md) | 2479 | `571889645708e09f0e51d93411582c3b8e49d085b95199350a6ff830a8d6b6d7` |
| `docs/research/opencode-databricks-routing/sources/raw/session-compaction.ts` | [doc-332](sources/raw/doc-332 - OpenCode-AI-Decide-sources-raw-session-compaction.ts.md) | 63616 | `c075858172512a164185a1ee008517f813610c90d68ec22cf6c5a16ed34b9449` |
| `docs/research/opencode-databricks-routing/sources/raw/session-context.ts` | [doc-333](sources/raw/doc-333 - OpenCode-AI-Decide-sources-raw-session-context.ts.md) | 13716 | `89520dbb0db78be6837906409c5c52cb1382aaf2a85b0504de789a6f4db43e7f` |
| `docs/research/opencode-databricks-routing/sources/raw/session-model-request.ts` | [doc-334](sources/raw/doc-334 - OpenCode-AI-Decide-sources-raw-session-model-request.ts.md) | 22113 | `b18faa94e739bf46e90d6ac0d8e40313c05dbeaff43f2229ec2d5341f6478fe8` |
| `docs/research/opencode-databricks-routing/sources/raw/session-runner-index.ts` | [doc-335](sources/raw/doc-335 - OpenCode-AI-Decide-sources-raw-session-runner-index.ts.md) | 2780 | `7b7bf06e236a9eaffa5a1da657178a4dd2ec9e4504d1f43b8625d4134ba18c2c` |
| `docs/research/opencode-databricks-routing/sources/raw/session-runner-llm.ts` | [doc-336](sources/raw/doc-336 - OpenCode-AI-Decide-sources-raw-session-runner-llm.ts.md) | 23691 | `d6f07fc3aa93307962977f23d89630a75646624d3f31eb8be58fb5d972d858d8` |
| `docs/research/opencode-databricks-routing/sources/raw/session-runner-model.ts` | [doc-337](sources/raw/doc-337 - OpenCode-AI-Decide-sources-raw-session-runner-model.ts.md) | 6329 | `7e9491602c925e4db07b959dc9567961b390199cfcb990ae798d34d691b2ddc0` |
| `docs/research/opencode-databricks-routing/sources/raw/session-runner-retry.ts` | [doc-338](sources/raw/doc-338 - OpenCode-AI-Decide-sources-raw-session-runner-retry.ts.md) | 2761 | `d2f78c3bc51e640122884565c26239d83f3a6e1beda1db9a58c406483c496d69` |
| `docs/research/opencode-databricks-routing/sources/raw/session-runner-step.ts` | [doc-339](sources/raw/doc-339 - OpenCode-AI-Decide-sources-raw-session-runner-step.ts.md) | 23137 | `8567b74308cd0ac3dbc9b0611b7257d89eb4a8206eeff9b78e443627d68ff1a6` |
| `docs/research/opencode-databricks-routing/sources/raw/session-runner-to-llm-message.ts` | [doc-340](sources/raw/doc-340 - OpenCode-AI-Decide-sources-raw-session-runner-to-llm-message.ts.md) | 14225 | `c880e768093921e618ec556771a2398eabe9c488ed44e28f32a109a01b609e52` |
| `docs/research/opencode-databricks-routing/sources/raw/session-system-prompt.ts` | [doc-341](sources/raw/doc-341 - OpenCode-AI-Decide-sources-raw-session-system-prompt.ts.md) | 1332 | `88f088f1bfa0b5e7dabfb6d3083c19d4203f7e12cc00a251494264a5b243f1dd` |
| `docs/research/opencode-databricks-routing/sources/raw/tool-model-policy.ts` | [doc-342](sources/raw/doc-342 - OpenCode-AI-Decide-sources-raw-tool-model-policy.ts.md) | 1200 | `8bc745e534d4b171176d210bcf11f027cacb322da6c8b571445fc7b4c098c494` |
| `docs/research/opencode-databricks-routing/sources/session-compaction-background.md` | [doc-343](sources/doc-343 - OpenCode-AI-Decide-sources-session-compaction-background.md.md) | 1081 | `da9cc7768cf33a12cc5e195d19ffe1352b91171a5827999ffb775f61b3e02a5d` |
| `docs/research/opencode-databricks-routing/sources/session-compaction.md` | [doc-344](sources/doc-344 - OpenCode-AI-Decide-sources-session-compaction.md.md) | 1062 | `7933b52db80aacc0c1497a9b31f0ced477900bc4089b8c684b00e77737dbabcf` |
| `docs/research/opencode-databricks-routing/sources/session-context.md` | [doc-345](sources/doc-345 - OpenCode-AI-Decide-sources-session-context.md.md) | 1062 | `2ab1096abcc2bce85ecb36908b3b452e58a5da9ae609b41ac7cdf7cd44a5bea8` |
| `docs/research/opencode-databricks-routing/sources/session-model-request.md` | [doc-346](sources/doc-346 - OpenCode-AI-Decide-sources-session-model-request.md.md) | 1053 | `f2ede5b44b04a94c2877ee339436f452269f6c2f38dca52b5ad5668ca349da0a` |
| `docs/research/opencode-databricks-routing/sources/session-runner-index.md` | [doc-347](sources/doc-347 - OpenCode-AI-Decide-sources-session-runner-index.md.md) | 1049 | `b59957c0422b2b8d08434d6906112d14fb666353a71bcf5ecc115e2ed81febd4` |
| `docs/research/opencode-databricks-routing/sources/session-runner-llm.md` | [doc-348](sources/doc-348 - OpenCode-AI-Decide-sources-session-runner-llm.md.md) | 1062 | `c522fdfae3211593c736e42f53c642e62d11fd2919e42939df8da89d605bbe95` |
| `docs/research/opencode-databricks-routing/sources/session-runner-model.md` | [doc-349](sources/doc-349 - OpenCode-AI-Decide-sources-session-runner-model.md.md) | 1062 | `c19dc0e7356b6ac4e430b99f96f5409e21879aec03614643d2c6b03070622797` |
| `docs/research/opencode-databricks-routing/sources/session-runner-retry.md` | [doc-350](sources/doc-350 - OpenCode-AI-Decide-sources-session-runner-retry.md.md) | 1077 | `ac1e9f39599f7e7fb71c9cb7abf11f93b7264ce40fcd246052621dd9b1a76264` |
| `docs/research/opencode-databricks-routing/sources/session-runner-step.md` | [doc-351](sources/doc-351 - OpenCode-AI-Decide-sources-session-runner-step.md.md) | 1027 | `28071800644f2e8cbbef631eba72344e32d25c96a36fe162b17f1bb1159e69df` |
| `docs/research/opencode-databricks-routing/sources/session-runner-to-llm-message.md` | [doc-352](sources/doc-352 - OpenCode-AI-Decide-sources-session-runner-to-llm-message.md.md) | 1115 | `5a5c02a6475f24aad8e1c503e31dbdc652ca8bac7386049bbcc15a4814b7b0b1` |
| `docs/research/opencode-databricks-routing/sources/session-system-prompt.md` | [doc-353](sources/doc-353 - OpenCode-AI-Decide-sources-session-system-prompt.md.md) | 1042 | `0fbece0dc7c41a6ebe6bed2e789b598e347786789e41528e485c0e72858b390e` |
| `docs/research/opencode-databricks-routing/sources/tool-model-policy.md` | [doc-354](sources/doc-354 - OpenCode-AI-Decide-sources-tool-model-policy.md.md) | 1030 | `3ce549a09200224b0c499ea063c5594ac09c6c9f1635813fe9c6436c33ab73e5` |
| `docs/research/opencode-databricks-routing/synthesis.md` | [doc-355](notes/doc-355 - OpenCode-AI-Decide-synthesis.md.md) | 7364 | `660b328577c6aa0ce5a10306fe8e4091361f825abc5dec31bd64e7813d6ce5b4` |
| `docs/research/opencode-databricks-routing/user-handoff.md` | [doc-356](notes/doc-356 - OpenCode-AI-Decide-user-handoff.md.md) | 34631 | `baf3e1529f8a7e20696bb468b563e02e9d01ff558b6023cea72234ad48e466b3` |
| `.scratch/ai-decide-chat/opencode/events/compaction-current.json` | [doc-357](measurements/doc-357 - OpenCode-measurement-compaction-current.json.md) | 1973 | `7993f04366917afce42067dcfd6f4448b7b4def95106bfa773c049d708cbcc63` |
| `.scratch/ai-decide-chat/opencode/events/compaction-economy.json` | [doc-358](measurements/doc-358 - OpenCode-measurement-compaction-economy.json.md) | 2115 | `8a4bf65798f1fa489f670bd292017aab910b12bcadec9df69591cb35dd8880c8` |
| `.scratch/ai-decide-chat/opencode/events/compaction-quality-unavailable.json` | [doc-359](measurements/doc-359 - OpenCode-measurement-compaction-quality-unavailable.json.md) | 1417 | `519ba1e5f0e555765e35f46c5cd51729fbdbba18cb143d4848d0f2cbba164882` |
| `.scratch/ai-decide-chat/opencode/events/compaction-quality.json` | [doc-360](measurements/doc-360 - OpenCode-measurement-compaction-quality.json.md) | 2068 | `533e6a9c555768f4ea09f4b810000d6be4ad84746685fa7180447dcaf08a9da7` |
| `.scratch/ai-decide-chat/opencode/events/compaction-sonnet.json` | [doc-361](measurements/doc-361 - OpenCode-measurement-compaction-sonnet.json.md) | 2068 | `3ff363900761eb677f24eee92d0a8944a806e89127dcdaaed5e4b46609b5276b` |
| `.scratch/ai-decide-chat/opencode/events/native-authless-failed.json` | [doc-362](measurements/doc-362 - OpenCode-measurement-native-authless-failed.json.md) | 599 | `9eb218b19d92922450446935f4051e39ee20ef86e236c550a93274e1fc46448f` |
| `.scratch/ai-decide-chat/opencode/events/native-auto-compaction-first.json` | [doc-363](measurements/doc-363 - OpenCode-measurement-native-auto-compaction-first.json.md) | 3256 | `c1ecfbb19f51110a33c6828d4445afc680475b194453aec462be70e7078f3ee1` |
| `.scratch/ai-decide-chat/opencode/events/native-benchmark.json` | [doc-364](measurements/doc-364 - OpenCode-measurement-native-benchmark.json.md) | 7142 | `7cda7ce82af1c1a7e4ac9abc81d15089bf3338eaac2150ac13df5400b663e5b1` |
| `.scratch/ai-decide-chat/opencode/events/native-default-assumption.json` | [doc-365](measurements/doc-365 - OpenCode-measurement-native-default-assumption.json.md) | 2081 | `b69be664acd027fa62059286cd082f37b5955a558df10c8c55e81256da5fb325` |
| `.scratch/ai-decide-chat/opencode/events/native-default-smoke.json` | [doc-366](measurements/doc-366 - OpenCode-measurement-native-default-smoke.json.md) | 2401 | `fc088b12d592bb0926ba297cb4eb819081710e057a89221b7327556f6f11400a` |
| `.scratch/ai-decide-chat/opencode/events/native-final-smoke.json` | [doc-367](measurements/doc-367 - OpenCode-measurement-native-final-smoke.json.md) | 2018 | `5d07545cb9198aa22b608cefc647f908fbe9379441ed8be1a8cb5da5fba80cb4` |
| `.scratch/ai-decide-chat/opencode/events/native-keyless-failed.json` | [doc-368](measurements/doc-368 - OpenCode-measurement-native-keyless-failed.json.md) | 226 | `c71b6b640e69192481fef1fb73d132c351ea170ef95118f5b8bc4a839272afde` |
| `.scratch/ai-decide-chat/opencode/events/native-warming.json` | [doc-369](measurements/doc-369 - OpenCode-measurement-native-warming.json.md) | 2350 | `6dd9db5d68ce8480773f85b08e42b27e5daadc466729307cb419c97dc8abd523` |
| `.scratch/ai-decide-chat/opencode/events/responses-final-spike.json` | [doc-370](measurements/doc-370 - OpenCode-measurement-responses-final-spike.json.md) | 26475 | `248fb903fef5b196046b7ecb319bbdef5f641b7a0e86ddbb83054300b38b732f` |
| `.scratch/ai-decide-chat/opencode/events/responses-spike.json` | [doc-371](measurements/doc-371 - OpenCode-measurement-responses-spike.json.md) | 26501 | `bd46b784b394f43a9771174dab95afc33eb6f29324105302508e3fd651c9f434` |
| `.scratch/ai-decide-chat/opencode/events/routing-benchmark.json` | [doc-372](measurements/doc-372 - OpenCode-measurement-routing-benchmark.json.md) | 8428 | `7aa099f4248fce9c2bb987a7df3323433d9fedf38866b16a5aabfc0c0e869055` |
| `.scratch/ai-decide-chat/opencode/events/routing-name-criteria.json` | [doc-373](measurements/doc-373 - OpenCode-measurement-routing-name-criteria.json.md) | 8667 | `fed05f669f8a6feedc512ad2b69e058e566180ec5d8775d1484658582af28268` |
| `.scratch/ai-decide-chat/README.md` | [doc-374](historical/doc-374 - Historical-routing-experiment-ai-decide-chat-README.md.md) | 14552 | `87843eb8b9a002bf9e8ba0e3e67e855e43ac25e7f022438ac5293e0e75f6cbf3` |
| `.scratch/model-routing-lab/README.md` | [doc-375](historical/doc-375 - Historical-routing-experiment-model-routing-lab-README.md.md) | 10908 | `513233c2e9186e1f69422c2f9809882651b778331bc29a02448ade923fdf466c` |
| `.scratch/model-routing-lab/results/benchmark.json` | [doc-376](historical/doc-376 - Historical-routing-experiment-model-routing-lab-results-benchmark.json.md) | 31661 | `7c8fa91e123dcbb0bfd80f38cc547f47a50a4eb50b3c26ada1a3dd065505eb1c` |
| `.scratch/model-routing-lab/results/criteria.json` | [doc-377](historical/doc-377 - Historical-routing-experiment-model-routing-lab-results-criteria.json.md) | 2803 | `1e43145de0da35ec3b2fe3ad2057575b70bdd6e7eab26c04694521bef8764e91` |
| `.scratch/model-routing-lab/results/availability.json` | [doc-378](historical/doc-378 - Historical-routing-experiment-model-routing-lab-results-availability.json.md) | 312 | `86e901159b883fc28f8dfb87c7ada57a53c0fbd286feef09c008611a8fad35f0` |
| `.scratch/model-routing-lab/results/generation.json` | [doc-379](historical/doc-379 - Historical-routing-experiment-model-routing-lab-results-generation.json.md) | 7467 | `251cb814c112156614ea46b242489119c2769e1ab63be6ca380b9bce9e22593d` |
| `.scratch/ai-decide-chat/results/import-audit.json` | [doc-380](historical/doc-380 - Historical-routing-experiment-ai-decide-chat-results-import-audit.json.md) | 182 | `f2594c96d6240a224e1376a5ffeb887fb8a835e36816b631096a10eb72b83019` |
| `.scratch/ai-decide-chat/results/validation.txt` | [doc-381](historical/doc-381 - Historical-routing-experiment-ai-decide-chat-results-validation.txt.md) | 3437 | `d3b10009789f8249165e5b70fa506a1edec76f4ec30e969f3068b9f66737bd1b` |
| `packages/opencode/.gitignore` | [doc-382](implementation/doc-382 - OpenCode-prototype-implementation-snapshot-1.md) | 22 | `c729300910841e3c9fe3441490b865463f7e59ac5839a3a02a980297fe12114e` |
| `packages/opencode/README.md` | [doc-382](implementation/doc-382 - OpenCode-prototype-implementation-snapshot-1.md) | 11558 | `82b60f986154472d542e57108ed73cb2c589d55c4d541c515b288f52c209663c` |
| `packages/opencode/config.ts` | [doc-382](implementation/doc-382 - OpenCode-prototype-implementation-snapshot-1.md) | 2577 | `a2a2a76790497d5df53f815cb4635f2a4fbf5d61ac3dd5900b7b51c400f7d34c` |
| `packages/opencode/context.test.ts` | [doc-382](implementation/doc-382 - OpenCode-prototype-implementation-snapshot-1.md) | 3074 | `2ba9460cfd26f9b1905f0f839a7c3ebcda01a4f697bf46b678acdfe3be9f9db2` |
| `packages/opencode/examples/opencode.jsonc` | [doc-382](implementation/doc-382 - OpenCode-prototype-implementation-snapshot-1.md) | 650 | `f6743750b0194cf03e7a8934d355a9087759a54739514fd4685f13b676a60e4b` |
| `packages/opencode/http.ts` | [doc-382](implementation/doc-382 - OpenCode-prototype-implementation-snapshot-1.md) | 2399 | `44841a61dcbb3032c532f1a0fe7e8111d012f4b9bf80e4a0efb70d7202faa79e` |
| `packages/opencode/index.ts` | [doc-382](implementation/doc-382 - OpenCode-prototype-implementation-snapshot-1.md) | 19208 | `f6a123ba890a19fc71c10c08aa741c40d1b4755ba84152eeb648096de0df3e9a` |
| `packages/opencode/package.json` | [doc-382](implementation/doc-382 - OpenCode-prototype-implementation-snapshot-1.md) | 808 | `89b9381d9a2cd42bcfe0595657f872b3e0e622b310374bf6200ecbfaf30d34e1` |
| `packages/opencode/plugin.test.ts` | [doc-382](implementation/doc-382 - OpenCode-prototype-implementation-snapshot-1.md) | 6778 | `2b9ed1c595e17d13de0db9000e29a68266df4d71631eafe777a4da7fc5c935c8` |
| `packages/opencode/policy.ts` | [doc-383](implementation/doc-383 - OpenCode-prototype-implementation-snapshot-2.md) | 11239 | `c4744978d2e06455572c741ddf74177c56b9ae6651d4a3c2480c7623cc7e61bb` |
| `packages/opencode/registry.ts` | [doc-383](implementation/doc-383 - OpenCode-prototype-implementation-snapshot-2.md) | 4885 | `d03cf927955ee58a50d6b4477d56c3796dfb8b9dcf00a158c5288a3f8c4ca2f1` |
| `packages/opencode/router.test.ts` | [doc-383](implementation/doc-383 - OpenCode-prototype-implementation-snapshot-2.md) | 4021 | `d8b52912fa5da5f824b33af146985e6114d0ff2d6b258bd193692031329ea754` |
| `packages/opencode/router.ts` | [doc-383](implementation/doc-383 - OpenCode-prototype-implementation-snapshot-2.md) | 4579 | `cd085e3d92956032f42ca391015f7479ea37e0a7335926f4238a214f164e95f2` |
| `packages/opencode/scripts/benchmark-native.ts` | [doc-383](implementation/doc-383 - OpenCode-prototype-implementation-snapshot-2.md) | 18952 | `3becad81c6d565eba3dd80feefd7b132ffc2ea1bedaead8a499d7ee191235ea2` |
| `packages/opencode/scripts/benchmark-routing.ts` | [doc-383](implementation/doc-383 - OpenCode-prototype-implementation-snapshot-2.md) | 3668 | `29ddd21701ed1cf8e0c63270c22dccf9334397dd07cad4f489d864842857db8d` |
| `packages/opencode/scripts/responses-spike.ts` | [doc-383](implementation/doc-383 - OpenCode-prototype-implementation-snapshot-2.md) | 5920 | `1a0b78c1b7f5039948a60b0c8bcef88be2bc50af665f4867a6fb7c4175de9b80` |
| `packages/opencode/telemetry.ts` | [doc-383](implementation/doc-383 - OpenCode-prototype-implementation-snapshot-2.md) | 1653 | `2b55102713f8c19ef63bf993c5df646fe3c7972b428aebda245060de5194aeb0` |
| `packages/opencode/types.ts` | [doc-384](implementation/doc-384 - OpenCode-prototype-implementation-snapshot-3.md) | 3897 | `81712da72f3e86fa8bb20cad9cffa43339ec5d94351db4b087680881d78d30b1` |
| `.scratch/ai-decide-chat/opencode/tsconfig.json` | [doc-384](implementation/doc-384 - OpenCode-prototype-implementation-snapshot-3.md) | 323 | `4a4bccad476a1eed100ddd077aa9a15fb149153580e6e281301df7d72fe3dd3e` |
| `.scratch/ai-decide-workspace/opencode.json` | [doc-384](implementation/doc-384 - OpenCode-prototype-implementation-snapshot-3.md) | 509 | `88c720862e292fbcd19ca8000a2f44785c9d060a89d885a25e8b53c459214776` |

### Delivery records

- [TASK-89: Ship lazy dbx code with shared AI Decide and native OpenCode](../../../archive/tasks/task-89%20-%20Ship-lazy-dbx-code-with-shared-AI-Decide-and-native-OpenCode.md)
- [TASK-89.1: Replace gateway AI Decide with the shared catalog-backed selector](../../../archive/tasks/task-89.1%20-%20Replace-gateway-AI-Decide-with-the-shared-catalog-backed-selector.md)
- [TASK-89.2: Add lazy dbx code and the reusable native OpenCode plugin](../../../archive/tasks/task-89.2%20-%20Add-lazy-dbx-code-and-the-reusable-native-OpenCode-plugin.md)
- [TASK-89.3: Complete native OpenCode context portability and routing observability](../../../archive/tasks/task-89.3%20-%20Complete-native-OpenCode-context-portability-and-routing-observability.md)
- [TASK-89.4: Wire packaged dbx code into the Lakebrain Paseo client](../../../archive/tasks/task-89.4%20-%20Wire-packaged-dbx-code-into-the-Lakebrain-Paseo-client.md)
