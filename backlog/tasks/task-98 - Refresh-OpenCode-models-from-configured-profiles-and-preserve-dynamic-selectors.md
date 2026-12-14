---
id: TASK-98
title: >-
  Refresh OpenCode models from configured profiles and preserve dynamic
  selectors
status: In Progress
assignee:
  - '@codex'
created_date: '2026-12-12T11:33:40Z'
updated_date: '2026-12-14T20:43:49Z'
labels:
  - opencode
dependencies: []
priority: high
type: bug
ordinal: 39000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The two-profile dbx code listing contains only FEVM-prefixed concrete models and splits AI Decide selectors alphabetically. Latest user corrections: do not strip existing models; add dynamically discovered profile models; check that hard-coded/configured models are preferred on conflicts. AI Decide must read candidates dynamically from the resulting active native registry.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Discovery preserves existing native/configured Databricks models, adds eligible models from every supplied profile, and preserves hard-coded/configured entries on identical public IDs.
- [x] #2 AI Decide reads eligible candidates dynamically from the active OpenCode registry, including additions, removals, and profile-scoped duplicates.
- [x] #3 All five selectors are registered together first without renaming public IDs; native CLI or UI ordering constraints are verified and reported.
- [x] #4 Deterministic regressions and the real two-profile model listing are validated; changes are committed and pushed without releasing.
- [x] #5 AI Decide defaults to one model decision per user turn and publishes a durable structured native OpenCode session metadata event that clients can read without creating another assistant step.
- [x] #6 All five selector display names use the normalized AI Decide - Auto, Prophet, Elite, Jackal, and Grunt format without changing public model IDs.
- [x] #7 AI Decide candidate groups preserve live catalog metadata and dynamically consider quality, release/update freshness, rankings or benchmark scores, latency, and cost without hard-coded model-version floors.
- [x] #8 Prophet is not limited to the first eight OpenCode registry entries and its live decision menu includes current frontier representatives such as GPT-5.6 or GPT-6 when the catalog reports them eligible.
- [x] #9 All five selectors build larger candidate groups from the available catalog and native OpenCode registry, allowing Claude, Grok, Gemini, and open-source families when their configured transport and runtime capabilities are eligible, without publisher, family, model-name, or version allowlists.
- [x] #10 Transport grouping uses registered OpenCode driver/settings and candidate limits are configurable; Unified Responses discovery uses active tool/text capabilities and service identity, fills missing limits only from exact native matches, and preserves existing configured transports without requiring native Responses or apply_patch flags.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Preserve configured/native Databricks entries and merge every explicitly configured profile without promoting ambient workspace credentials.
2. Publish the model-provider plugin's live catalog-derived coding eligibility for the current OpenCode location and restrict AI Decide candidates to that set without model or endpoint allowlists.
3. Keep fixed-model selection unchanged and route selectors once per user turn by default, while preserving explicit session and step modes.
4. Publish each new selection through native durable OpenCode session metadata with readable text and structured selector, turn, model, variant, and routing observation data. Do not create synthetic messages or client-specific integration.
5. Normalize all five selector display names to AI Decide - Auto, Prophet, Elite, Jackal, and Grunt while retaining public IDs.
6. Validate focused packages, the global plugin setup from the repository and another directory, multi-turn response counts, durable metadata, formatting, lint, docs links, and lockfile integrity; commit and push without releasing.

7. Publish each live routing model with its discovered catalog metadata instead of only its OpenCode ID, preserving the model-provider as discovery owner.

8. Build AI Decide candidates from those catalog-backed endpoints and a shared transport route so the existing router dynamically groups by model family/class and compares freshness, quality profile, rankings, benchmarks, latency, and price rather than registry order.

9. Add deterministic regressions for frontier models appearing after older entries, then validate the live Prophet candidate menu, focused packages, and global OpenCode behavior before committing and pushing.

10. Join native OpenCode models to catalog records without replacing their configured transport, derive route groups from native provider transport settings, and keep direct discovered models gated by catalog Unified Responses support.

11. Expand the shortlist with a settings-driven candidate budget and catalog-derived Pareto representatives so all useful families and tradeoff points can participate across Auto, Prophet, Elite, Jackal, and Grunt.

12. Add deterministic multi-family regressions and repeat live two-profile validation for all five selectors, including Claude, Grok, Gemini, and open-source models when the active registry exposes compatible transports.

13. Integrate the completed OpenCode implementation with current main and the user-authorized dirty main-checkout documentation changes; audit completed Backlog branches, run the native full-validation release transaction with authored notes, and verify tag, main, publication, and workflow status. Keep the separately reproduced E2 GLM serving limitation open.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
User superseded the earlier strip requirement before implementation: retain existing models and merge discovered models with discovered entries winning public-ID conflicts. No config removal was implemented. Direct per-profile probes found 38 E2 and 29 FEVM eligible models; native two-profile CLI currently lists only 29 FEVM models plus selectors.

Latest correction supersedes the earlier discovered-wins request: check and preserve hard-coded/configured priority. Root cause of missing E2 is verified: plugin configUtils elevates root dotenv DATABRICKS_HOST (FEVM) to an explicit auth host for the E2 profile; E2 then discovers zero endpoints. The auth owner correctly ignores ambient credentials for explicit profiles when they are not promoted to explicit options. Native models CLI in installed 2.4.5 unconditionally sorts full provider/id strings lexicographically, ignoring registration order.

December 14, 2026 release/host follow-up: 0.11.66 is released and installed globally. Final native Paseo discovery through dbx opencode with the two explicit MODEL-GATEWAY profiles lists 155 models, including 38 E2-scoped and 29 FEVM-scoped entries, retained native/configured entries and Auto, Prophet, Elite, Jackal and Grunt selectors. Evidence: /private/tmp/dbx-opencode-paseo-final-models.json. Both an E2-scoped model and Auto complete real native inference; global Auto also succeeds. The command is now dbx opencode (TASK-101). This records current operational evidence only; the remaining task criteria and historical implementation/test closeout have not been independently reconciled here, so status and acceptance checks are unchanged.

December 14, 2026 live Paseo regression: Auto selected `databricks/databricks-deepseek-v4-1-flash-1017-fast#low`; Databricks rejected the request because that direct fast service alias also carried `service_tier: priority`. A direct matrix confirmed `system.ai.deepseek-v4-1-flash-1017-fast` succeeds without `service_tier`, while the same alias fails with it; the base alias accepts priority. This is a retained configured/native-model normalization issue, not discovered-profile auth.

December 14, 2026 catalog-driven Fast correction (unreleased): the native OpenCode catalog supplies the upstream `modelID` and optional request body. The provider transform now normalizes that upstream identity through the existing `@dbx-tools/model` `modelServiceName` policy before explicit OpenCode overrides; it does not infer a Fast alias from the public ID or keep an endpoint allowlist. It retains catalog body and reasoning variants. In a native registration probe, 83 active catalog entries retained their request bodies; six non-chat/disabled entries were not registered; explicit custom overrides still won. Focused OpenCode tests: 28 passed; provider source/test typecheck, package compile, targeted ESLint/Prettier, and docs link check passed. The affected DeepSeek Fast model completed a real archived prompt using the bare global `opencode` and the Paseo-configured `dbx opencode` launcher after a local package archive was installed globally as a temporary dependency override (no release). Evidence: /private/tmp/opencode-catalog-verify/global-fast-turn.jsonl and dbx-fast-final.jsonl. A separate Auto prompt selected Kimi Fast and returned gateway `INTERNAL_ERROR: Could not route request` repeatedly; it was interrupted. An earlier Auto probe selected `system.ai.gpt-6-2-sol` and received 404. These are distinct from the original priority-tier 400 and are not represented as a successful Auto or live Paseo chat verification. Existing Paseo-owned OpenCode server processes predate the local package install; no daemon restart or live session replacement was performed.

December 14, 2026 follow-up: user asked whether native model selection can eventually appear in Paseo. Installed OpenCode 2.4.5 publishes `session.model.selected` for session preference and durable `session.step.started` carrying `data.model` (providerID, id, variant) and assistantMessageID. Assistant messages retain the resolved model, as confirmed in the failed Auto probes. A future Paseo consumer should keep requested Auto separate from the actual per-step target; no custom event, model-name lookup table, or Paseo UI integration was added here. Repository `slop:review` also passed (1313 files analyzed).

December 14, 2026 released-runtime verification: the configured global Bun manifest has @dbx-tools/cli 0.11.67 and no temporary dbx-tools package override; the installed transitive @dbx-tools/opencode, @dbx-tools/opencode-model-provider and @dbx-tools/opencode-ai-decide packages all report 0.11.67. The desktop-managed Paseo provider remains configured with dbx opencode, E2 then FEVM, and reports Ready with 155 models, all five selectors, and databricks/databricks-deepseek-v4-1-flash-1017-fast. A newly created Paseo OpenCode agent bf316e4c-043f-4b98-b272-dfadc2dae09f selected that exact Fast model and returned PASEO_OPENCODE_01167_OK. This proves new Paseo sessions pick up the released packages without a daemon restart.

The gpt-sol 404 was transient stale runtime/catalog state: after refresh, both the virtual alias and concrete databricks-gpt-6-1-sol probes succeeded. No token permission change was required; a permission failure would need separate 401/403 evidence.

Model identity normalization remains catalog-driven: the provider derives the upstream service through modelServiceName from each native catalog modelID on every registry refresh, preserves the catalog request body, and applies explicit native overrides afterward. There is no DeepSeek/Fast endpoint allowlist or public-ID suffix inference. OpenCode 2.4.5 also exposes requested session selection through session.model.selected and the resolved per-step provider/model/variant through session.step.started and assistant message metadata. A future Paseo consumer can show requested Auto separately from the resolved target without a dbx-tools lookup table; that consumer integration is outside this repository change.

December 14, 2026 regression after closeout: a new Paseo databricks/auto session at 1:14 PM selected databricks/system.ai.gpt-6-2-sol#low. OpenCode persisted a 404 ENDPOINT_NOT_FOUND for that resolved model. The model is one of 83 retained native catalog entries but is absent from both live profile-scoped discovery sets, so restarting alone cannot make it eligible. Reopened the task to make AI Decide consume the model-provider plugin live-discovery set rather than every active native catalog entry.

December 14, 2026 scope extension: user requested per-turn routing by default, a native durable selection record readable by Paseo, and consistent `AI Decide - <Selector>` display names. Public IDs remain unchanged.

December 14, 2026 native metadata verification: removed the synthetic-message approach after live OpenCode proved that even a queued non-resuming synthetic message could start another assistant step. The final implementation calls native session.update, which emits durable session.metadata.updated data under dbx-tools.ai-decide.selection. A two-turn archived global OpenCode session produced exactly two user messages and two assistant messages; metadata updated to the latest user-turn ID and contained readable text, the resolved profile-scoped GPT-5.1 model, reasoning variant, and AI Decide observation. A separate plain opencode Auto run from /private/tmp also produced exactly one assistant response and the native selection metadata. The worktree and /private/tmp model listings were identical at 37 entries and included all five unchanged selector IDs. No Paseo-specific implementation or documentation was added; disabling Enhance Timeline only changes client-side presentation of native events.

December 14, 2026 apparent-stall diagnostic: the native Test conversation session completed successfully. AI Decide selected GPT-5.1 with high reasoning in 205 ms. OpenCode recorded the assistant step immediately, then waited 46.7 seconds for the first visible token; the full visible response streamed and completed about 0.21 seconds later. The session ended succeeded with no retry or error. This was model/reasoning time before visible output, not plugin routing, metadata publication, or lack of Unified Responses streaming.

December 14, 2026 Prophet regression diagnosis: the live catalog reports GPT-5.6 and GPT-6 models as active, tool-capable, apply-patch-capable candidates, but the OpenCode adapter discarded catalog metadata, used a unique route ID per model, and relied on the shared default eight-candidate shortlist. That made registry order the effective cutoff, so the exact Prophet turn considered GPT-5.1 through GPT-5.5 and never saw GPT-5.6 or GPT-6. The fix must reuse catalog signals and shared routing policy rather than adding a version allowlist.

December 14, 2026 catalog-ladder implementation: the model-provider process registry now publishes each exact OpenCode model ID with its owning ServingEndpointSummary instead of only a string ID. AI Decide preserves the live catalog/profile/class metadata, uses one shared Unified Responses route for grouping, and constructs family x dynamic class ladders before the bounded decision request. Eligibility is capability-driven (active chat, tools, Responses, system.ai identity; apply_patch for coding selection) rather than a publisher, model, or version allowlist.

All five objectives now choose each ladder-rung representative from catalog data: Auto orders quality, cost, speed, then freshness; Prophet orders quality, benchmark evidence, freshness, speed, then cost; Elite orders task benchmarks, quality, freshness, speed, then cost; Jackal orders speed, quality, cost, then freshness; Grunt orders cost, quality, speed, then freshness. Pairwise comparisons treat missing data as unknown. AI Decide receives profile scores, rankings, task benchmarks, release/update dates, price, latency/throughput, capabilities/limits, and recent health.

Focused validation passed: 39 tests across @dbx-tools/model, @dbx-tools/opencode-model-provider, and @dbx-tools/opencode-ai-decide; all three package compiles; all three test TypeScript projects; targeted ESLint; repository format check; docs source check; and docs link check. A live two-profile catalog probe found 32 coding-eligible profile-scoped models and produced catalog-derived menus for every objective. Temporary global package verification then produced successful native OpenCode turns for Prophet, Auto, Elite, Jackal, and Grunt. Prophet's live menu was GPT-5.6 Sol, GPT-6.1 Terra, and GPT-6 Luna instead of the first eight registry entries; every durable selection used route databricks-unified-responses. Evidence: /private/tmp/dbx-live-ai-decide-ladders.json, /private/tmp/dbx-opencode-prophet-frontier3-session.json, and /private/tmp/dbx-opencode-selector-live-summary.jsonl.

December 14, 2026 scope clarification: candidate groups may be larger and should include Claude, Grok, Gemini, and open-source families whenever the live catalog plus OpenCode native transport establish eligibility. This must remain dynamic; no publisher, family, model-name, version, or endpoint allowlist is acceptable.

December 14 continuation: removed incorrect native Responses/apply_patch discovery gates after live Unified Responses function-call probes succeeded for Claude, Grok, Gemini, GPT-OSS, Qwen, and Llama. Missing Grok limits are filled only from exact native OpenCode identities; catalog values retain priority. Isolated native model discovery now lists both profile-scoped Grok sets plus all five selectors.
The latest 30-call matrix used 96 registered candidate identities and retained 16 models from 10 families within 31-32 KiB. All routing calls succeeded. Migration prompts chose Claude Sonnet 5.5 high across all five objectives; Jackal quick triage chose Gemini 3.5 Flash Lite. The adversarial README no longer forced the most-expensive/max-effort choice, but selected tiers still varied. These are routing/protocol observations, not proof of answer quality or prompt-injection immunity.
Native Prophet response succeeded using only temporary XDG config and workspace source plugins. Read-back confirmed durable dbx-tools.ai-decide.selection metadata with selector, user-turn ID, concrete model, variant, probabilities, confidence, and router timing. Global configuration/packages and Paseo have not been changed or restarted in this continuation.

Final catalog-only refinement and retest: shared catalog summaries now assign chat bands only from published quality-score quantiles; the name-based fallback remains a separate legacy picker policy and is no longer presented as catalog metadata. Unscored models remain unclassified, and explicit caller classes are honored. The final native-inventory matrix supersedes the previous menu/results snapshot: 96 candidate identities; 16-17 offered models from 10 families for every objective; 30/30 routing calls successful; requests 30,584-32,654 bytes; slowest observed router call 494 ms. Current examples: Prophet routine coding selected Claude Opus 5.5 high, Prophet migration selected Gemini 4 Argon high, Elite migration selected Claude Opus 5.5 high, Jackal quick triage selected Gemini 3.5 Flash Lite low, Grunt routine coding selected GPT-5.4 Nano medium. Choices remain probabilistic and are not scored answer-quality evidence.
Native integration: Prophet, Elite, Jackal, and Grunt each produced exactly the expected MULTIFAMILY_NATIVE_OK response with no tool calls. Auto selected E2 GLM 5.3 Flash and failed upstream after native retries. Direct minimal requests reproduced HTTP 500 Could not route request on E2 with both stream=false and stream=true; the identical GLM service/effort succeeded HTTP 200 on FEVM in both modes. This is a verified profile-specific serving mismatch despite active catalog metadata, not evidence of a missing token scope. No model/profile denylist or silent cross-workspace replay was introduced. Keep TASK-98 open for this runtime limitation.
Validation: 125 shared model unit tests, 13 provider unit tests, 12 selector unit tests, 153 gateway Bun unit tests plus 9 gateway Vitest tests passed. Final changed-source/test TypeScript checks and the three package compiles passed. Repository format check, targeted ESLint (native eslintrc mode), documentation source and README policy gates, 266-page generated-link check, Python binding freshness, version and lockfile checks passed. Configured slop:review hard gate passed. Added an opt-in reproducible 30-call routing/protocol smoke test using explicit DATABRICKS_PROFILES; it does not claim task-answer quality. No dependencies, global OpenCode settings, installed packages, or daemon configuration changed; no release/deployment performed.

December 14, 2026 lifecycle follow-up: checked GLM 5.3 Flash against a fresh download of the authoritative published catalog, not only the earlier effective summary. The published index still identifies schema 16 as latest, updated 2026-12-13T21:44:52.730095Z; @dbx-tools/dbx-model-catalog 0.3.2 reads that schema. databricks-glm-5-3-flash is active with no retirement entry or notices, and its AWS/Azure/GCP availability statuses are active. GLM 5.2 is the deprecated model; the catalog records February 4, 2027 retirement. The current native OpenCode models cache also marks GLM 5.2 deprecated and does not mark GLM 5.3 Flash deprecated. Created new catalog clients for both explicit MODEL-GATEWAY profiles with persistent caching disabled and read effective catalogs before and after refreshWorkspace(): both return current workspace data, exact public identity matches, GLM 5.3 Flash active and GLM 5.2 deprecated even though both endpoint states are READY. Catalog overlay rules do not overwrite matched public status. Evidence: /private/tmp/dbx-glm-catalog-index.json, /private/tmp/dbx-glm-public-catalog-installed-schema.json, /private/tmp/dbx-glm-lifecycle-check.mts, and /private/tmp/dbx-glm-lifecycle-check.json. Existing provider eligibility requires catalog.status === active; six focused provider registry and model overlay tests passed. No hard-coded exclusion or product change is warranted by this deprecation check. The previously reproduced E2-only HTTP 500 remains an unresolved serving/catalog availability mismatch, not a demonstrated lifecycle-filter, stale-cache, or permission failure. No release, installation, global configuration change, or daemon restart performed.

December 14, 2026 release authorization: user requested merging with main and running bun run release, including dirty changes and any completed Backlog feature branches. Audited local and remote refs after fetch. The recent completed test-audit, Vite peer, slide-tool, lean-CLI, and portable-brand branches are already ancestors of main; older patch-equivalent, superseded, or unfinished experimental branches and dirty unrelated feature worktrees are not release inputs. The main checkout had ten dirty documentation/tooling files; preserved a preintegration patch, ran 12 documentation-policy tests, validated 267 generated Markdown pages, and passed focused Prettier checks. Committed and pushed that exact dirty-main change set as a1b7e7ea7. The release will use its native merged-candidate transaction and default full validation; no demo deployment or daemon restart requested.

Release integration checkpoint: the first native release attempt stopped before full validation, versioning, or publication because both main 0.11.68 and this branch changed generated Graphiti Python binding fingerprints. Merged main into the source branch, ran one owner-driven Projen synthesis and the native Python binding generator; no authored-source conflicts occurred and no generated file was hand-edited. Corporate-registry install, frozen-lockfile install, lockfile policy, version check, and 39 focused merged model/provider/selector tests passed. Retrying the normal full-validation release is required because the first attempt did not reach validation.

The first full release validation stopped before versioning or publication on two integration omissions: the Mastra economy-objective test decoded the previous choice.model wire description instead of the shared candidate key, and the generated reuse package catalog had the old selector description. Updated only that consumer test to parse AiDecideRequestSchema, derive AI_DECIDE_PATH from its owner, and resolve the candidate key; regenerated the package catalog through its native generator. All 18 Mastra model tests, focused ESLint, formatting, and the complete documentation/267-page link gate pass. Saved and pushed these fixes as 740536116. A direct package-wide Mastra test tsconfig invocation also exposes pre-existing cross-package fixture rootDir and ES2023 findLast configuration errors in unchanged tests; no unrelated configuration repair is included. Full default release validation will be rerun; --no-validation is not appropriate because the preceding full suite did not pass.

The changed Mastra model test also passes a focused inherited-config TypeScript check using the existing package test settings, repository-wide rootDir for its existing cross-package fixture import, explicit installed type roots, and only model.test.ts as the test entry. No runtime or schema implementation was changed by the validation repair.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
OpenCode now preserves configured/native Databricks models while adding profile-scoped discoveries, and AI Decide only routes to models the provider plugin confirmed from live catalog discovery. Eligibility is catalog-derived; there are no model or endpoint allowlists, and explicit configured entries retain precedence.

AI Decide routes once per user turn by default and publishes each new resolution through native durable OpenCode session metadata under `dbx-tools.ai-decide.selection`. The payload includes readable text, selector, user-turn ID, resolved provider/model/display name/variant, and the routing observation. It does not create a synthetic message or another assistant step. Selector display names are normalized to `AI Decide - Auto`, `Prophet`, `Elite`, `Jackal`, and `Grunt`; public IDs are unchanged.

Focused validation passed: 22 unit tests across the provider and selector packages, both package compiles, both test TypeScript projects, targeted ESLint and Prettier, docs link validation, lockfile validation, and a frozen Bun install. Plain global `opencode models` returned identical 37-model catalogs from the worktree and `/private/tmp`. A two-turn Auto session produced exactly two assistant responses and updated durable selection metadata to the second user turn; a separate Auto run from `/private/tmp` produced one response and the same metadata. The global OpenCode service was restarted for verification only. No release was run.

A final live TUI check confirmed that a turn which appeared stalled had already routed in 205 ms and was waiting on GPT-5.1 high reasoning. It produced its first visible token after 46.7 seconds and then completed normally. No additional code or runtime restart was required.
<!-- SECTION:FINAL_SUMMARY:END -->
