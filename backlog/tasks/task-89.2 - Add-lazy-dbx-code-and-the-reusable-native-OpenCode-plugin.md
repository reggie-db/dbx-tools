---
id: TASK-89.2
title: Add lazy dbx code and the reusable native OpenCode plugin
status: Backlog
assignee: []
created_date: '2026-12-11T22:58:22Z'
updated_date: '2026-12-11T23:04:05Z'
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
The user wants the same routed coding experience from a CLI, installed only when used, instead of requiring a Lakebrain checkout or a separate chat interface. Package the reusable native OpenCode integration as @dbx-tools/code with consolidated dbx code orchestration. The linked implementation snapshots preserve the working scratch hooks/scripts/tests plus the incomplete local promotion; they are migration input, not release-ready manifests or proof that the new package already builds.

The public OpenCode AI Decide selectors are Auto (AI Decide), Prophet (Maximum), Elite (Advanced), Jackal (Fast), and Grunt (Economy). The linked selector specification owns the exact requested display text, task examples and model/effort/route semantics; it supersedes prototype selector names.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Invoking dbx code lazily acquires the optional coding capability and compatible pinned OpenCode runtime through configured corporate registries; unrelated dbx commands and top-level help do not install OpenCode.
- [ ] #2 Heavy runtime dependencies are absent from ordinary CLI installation unless required; dynamic import alone is not claimed to deliver lazy installation, and no blocked-registry direct-download workaround is introduced.
- [ ] #3 Concurrent first launches share safe installation, later launches reuse a validated installation, updates are explicit, and supported core installation/process/lifecycle owners are reused rather than duplicated.
- [ ] #4 CLI options use current owning schemas/cli-args; native arguments, working directory, terminal I/O, signals, cancellation and exit status are preserved without an unnecessary background service.
- [ ] #5 Authentication requires an explicitly resolved Databricks profile or configured host/token and supports an explicit config file; credentials are never hardcoded, persisted in discoverable settings or logged.
- [ ] #6 The reusable OpenCode plugin loads through verified public extension points without Lakebrain/Paseo imports or an inference proxy/model-gateway dependency.
- [ ] #7 One logical Databricks provider exposes real catalog models plus Auto/AI Decide, Prophet/Maximum, Elite/Advanced, Jackal/Fast and Grunt/Economy selectors with the exact descriptions and task examples in the linked specification; metadata has one owner, superseded prototype selectors are removed and pinned real models bypass AI Decide.
- [ ] #8 All supported GPT and Claude inference uses the existing native Responses driver and correct catalog service aliases at the authenticated workspace Unified Responses endpoint; speculative unsupported parameters are omitted.
- [ ] #9 Adaptive routing retains independent persisted model affinity per real session/child through tool loops, reroutes at clean user-turn boundaries, and supports documented session/turn/step modes without routing every tool by default.
- [ ] #10 Native tools, files, shell, configured MCPs, agent instructions, history, subagents and permissions remain available; the plugin adds no allowlist, filesystem sandbox, hidden turn cap or toy chat interface.
- [ ] #11 Installed resolver ordering, same-provider rule, resolved limits/history identity, operation kinds and early tool-snapshot limitation are verified and documented for the shipped OpenCode pin without a source patch.
- [ ] #12 Native auxiliary operations avoid unnecessary AI Decide calls; low-cost titles and quick disposable summaries can use the economy objective, while compaction uses native agents.compaction.model as its single owner and is not silently downgraded by a primary Grunt selection.
- [ ] #13 Projen owns package/catalog/dependency changes and generated exports; the published packed import, native registration/discovery and CLI clean-install path pass focused tests.
- [ ] #14 Installation, standalone usage and real/virtual model selection are documented from generated parser help where applicable, with supported features and remaining limits distinguished.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
