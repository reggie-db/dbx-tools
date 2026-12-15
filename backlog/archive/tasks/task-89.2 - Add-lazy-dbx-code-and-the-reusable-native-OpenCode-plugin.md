---
id: TASK-89.2
title: Add lazy dbx code and the reusable native OpenCode plugin
status: Done
assignee:
  - '@codex'
created_date: '2026-12-11T22:58:22Z'
updated_date: '2026-12-12T08:04:10Z'
labels:
  - backend
  - infrastructure
dependencies:
  - TASK-89.1
references:
  - packages/js/node/model/src/selection.ts
  - packages/js/node/model/src/metadata.ts
  - packages/js/node/appkit-model-gateway/src/ai-decide.ts
  - packages/js/cli/dbx-tools/src/cli.ts
  - packages/js/cli/dbx-tools/src/genie-code/install.ts
  - packages/js/node/core/src/bin.ts
documentation:
  - >-
    backlog/docs/research/opencode-ai-decide/doc-385 -
    DBX-Code-and-shared-AI-Decide-current-handoff.md
  - >-
    backlog/decisions/decision-1 -
    Share-AI-Decide-routing-and-ship-a-lazy-native-OpenCode-capability.md
  - >-
    backlog/docs/research/opencode-ai-decide/doc-386 -
    OpenCode-AI-Decide-selector-modes-and-task-examples.md
parent_task_id: TASK-89
priority: high
type: feature
ordinal: 19000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Package the reusable native OpenCode integration as @dbx-tools/code with consolidated dbx code orchestration. The launcher must keep OpenCode outside the ordinary CLI dependency graph, run the pinned runtime through Bun's configured corporate registry and native package cache, and delegate authentication to @dbx-tools/auth. The public OpenCode AI Decide selectors are Auto (AI Decide), Prophet (Maximum), Elite (Advanced), Jackal (Fast), and Grunt (Economy). The linked selector specification owns the exact requested display text, task examples, and model, effort, and route semantics.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Invoking dbx code acquires the compatible pinned OpenCode runtime only when used through Bun's configured corporate registry and native package cache; unrelated dbx commands and top-level help do not acquire OpenCode.
- [x] #2 Heavy runtime dependencies are absent from ordinary CLI installation, and no blocked-registry direct-download workaround is introduced.
- [x] #3 The launcher reuses Bun's native package acquisition and cache instead of maintaining a custom install directory, lock, activation, rollback, update, or executable lifecycle.
- [x] #4 CLI options use current owning schemas and cli-args; native arguments, working directory, terminal I/O, signals, cancellation, and exit status are preserved without an unnecessary background service.
- [x] #5 Shared profile and config-file options pass directly to @dbx-tools/auth inside the plugin; ambient auth remains owned by that package, and the launcher does not trigger CLI authentication, persist credentials, or log them.
- [x] #6 The reusable OpenCode plugin loads through verified public extension points without Lakebrain or Paseo imports and without an inference proxy or model-gateway dependency.
- [x] #7 One logical Databricks provider exposes the full supported real catalog model list plus Auto, Prophet, Elite, Jackal, and Grunt; real models bypass AI Decide, while only the bounded AI Decide projection collapses candidates by family, class, and route using newest-first catalog statistics.
- [x] #8 All supported GPT and Claude inference uses the existing native Responses driver and normalized catalog service aliases at the authenticated workspace Unified Responses endpoint; speculative unsupported parameters are omitted.
- [x] #9 Adaptive routing retains independent persisted model affinity per real session and child through tool loops, reroutes at clean user-turn boundaries, and supports documented session, turn, adaptive, and step modes.
- [x] #10 Native tools, files, shell, configured MCPs, agent instructions, history, subagents, and permissions remain available; the plugin adds no allowlist, filesystem sandbox, hidden turn cap, or toy chat interface.
- [x] #11 Installed resolver ordering, same-provider rule, resolved limits and history identity, operation kinds, and the early tool-snapshot limitation are verified and documented for the shipped OpenCode pin without a source patch.
- [x] #12 Native auxiliary operations avoid unnecessary AI Decide calls; titles and disposable generation can use the configured or inexpensive objective, while native compaction ownership remains independent from the primary selector.
- [x] #13 Projen owns package, catalog, dependency, and generated export changes; published packed root, plugin, and API imports plus native registration, discovery, CLI launch, and real Auto inference pass focused validation.
- [x] #14 Installation, standalone usage, real and virtual model selection, routing behavior, and remaining limits are documented from generated parser help where applicable.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Add the Projen-owned @dbx-tools/code package and pinned OpenCode 2.4.5 catalog entries while keeping OpenCode outside the ordinary CLI dependency graph.
2. Register every supported accessible GPT and Claude model plus the five selectors through OpenCode 2.4.5 public provider and model hooks. Send inference directly through the native Responses driver, normalize service aliases through @dbx-tools/model, pass common reasoning options through native variant settings, and delegate authentication to @dbx-tools/auth.
3. Route only virtual selectors through shared selectWithAiDecide. Preserve original OpenCode messages and request bodies, retain session and child-session affinity, and bound the disposable AI Decide projection by grouping family, capability class, and route, preferring newer generations before catalog quality, rank, benchmark, speed, latency, cost, and context statistics.
4. Implement dbx code as a lazy CLI surface that runs the pinned OpenCode package with bun x, --trust, and the configured corporate registry. Forward cwd, terminal streams, arguments, signals, cancellation, exit status, profile, and config-file options without a custom installation lifecycle or CLI auth flow.
5. Validate deterministic model, routing, transport, auth, package, and CLI behavior, then verify native model discovery and a real databricks/auto request. Regenerate CLI documentation, reconcile consumer guidance, test packed imports, and complete the task with recorded evidence.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Replaced the earlier custom installer with Bun's native package acquisition and cache. The launcher runs @opencode/cli@2.4.5 through bun x --trust and the configured corporate registry, while the local workspace plugin is used during development and the exact published @dbx-tools/code version is used by consumers. Authentication options pass to @dbx-tools/auth without invoking dbx auth. AI Decide now collapses only its bounded projection by family, capability class, and route, always preferring newer catalog generations and then catalog statistics. OpenCode discovery retains the full supported Databricks GPT and Claude list. Live Auto routing selected databricks-gpt-6-luna and returned exactly hello after normalizing the system.ai service alias and applying reasoning effort through native driver settings.

Defaulted dbx code to OpenCode native standalone mode so every launch receives its injected Databricks plugin configuration rather than attaching to another client such as Paseo. Added --no-standalone as an explicit wrapper override. Enabled OpenCode's native OPENCODE_DISABLE_FREE_MODELS filter while preserving the complete Databricks model registry. Live validation showed the default command selects databricks-gpt-6-luna for databricks/auto and returns hello; model discovery lists the five selectors and every supported Databricks GPT and Claude model without bundled Muse free models.

Final validation on December 12, 2026: @dbx-tools/model, @dbx-tools/code, and @dbx-tools/cli compile successfully. Model tests passed 114/114, native OpenCode package tests passed 17/17, and the four changed CLI suites passed 10/10. format:check, docs:check-readmes, docs:link-check, bun-lockfile --check, bun install --frozen-lockfile, and git diff --check passed. Published-archive validation and live native discovery/Auto inference were completed earlier in this implementation; Auto selected databricks-gpt-6-luna and returned the requested exact response while the model list retained all supported Databricks GPT and Claude models plus the five selectors and omitted bundled free models.

A repository-wide bun run build was attempted. It exposed sandbox process/cache limitations and unrelated existing failures, including duplicate imports in packages/js/ui/mastra/src/support/mastra-client.ts and an AppKit model-gateway import-order warning. An isolated dependency install also found two transitive versions unavailable through the corporate proxy. Focused compilation, tests, packed imports, frozen repository install, documentation gates, and live runtime evidence all passed. No release or deployment was performed.

Release confirmation on December 12, 2026: v0.11.61 completed GitHub Actions workflow 48948927909, including Node and Python publication, GitHub Pages deployment, and public registry verification. The global installation contains @dbx-tools/cli@0.11.61 and @dbx-tools/code@0.11.61. Global dbx code model discovery listed the complete Databricks catalog and Auto, Prophet, Elite, Jackal, and Grunt with Routerly absent. A live databricks/auto request selected databricks-gpt-6-luna and returned DBX_AUTO_OK.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Released @dbx-tools/code and the lazy dbx code launcher in v0.11.61. The native OpenCode plugin delegates authentication to @dbx-tools/auth, preserves OpenCode messages and native capabilities, exposes the supported Databricks catalog plus Auto, Prophet, Elite, Jackal, and Grunt, and routes virtual selectors through the shared bounded AI Decide implementation. Standalone mode remains the default and --no-standalone opts into the background service. GitHub Actions workflow 48948927909 published Node and Python artifacts, deployed documentation, and verified public registry availability. The global 0.11.61 installation listed the Databricks catalog without Routerly, and a live databricks/auto request selected databricks-gpt-6-luna and returned DBX_AUTO_OK.
<!-- SECTION:FINAL_SUMMARY:END -->
