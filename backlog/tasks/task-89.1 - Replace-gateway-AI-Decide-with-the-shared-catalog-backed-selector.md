---
id: TASK-89.1
title: Replace gateway AI Decide with the shared catalog-backed selector
status: Backlog
assignee: []
created_date: '2026-12-11T22:58:22Z'
updated_date: '2026-12-11T23:04:05Z'
labels:
  - backend
  - infrastructure
dependencies: []
references:
  - packages/js/node/model/src/selection.ts
  - packages/js/node/model/src/metadata.ts
  - packages/js/node/appkit-model-gateway/src/ai-decide.ts
  - packages/js/cli/dbx-tools/src/cli.ts
  - packages/js/cli/dbx-tools/src/genie-code/install.ts
  - packages/js/node/core/src/bin.ts
  - backlog/tasks/task-2 - Add-rate-limit-model-chains.md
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
type: refactor
ordinal: 18000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The existing gateway AI Decide and Lakebrain prototype duplicate selection work. The prototype supplies actual prices, model descriptions, dated domain ranks/latency, bounded conversation context and a cross-tier choice, while the gateway currently has cost-score/best-rank projection and earlier difficulty-class pruning. Consolidate under the existing model owner and replace the old gateway implementation outright, updating all callers together. No preserve-old-behavior policy, compatibility alias, dual-router path or comparison phase is requested. The independent smart-router service and TASK-2 rate-limit/event contracts are related owners to respect, not instructions to delete those features.

The public OpenCode AI Decide selectors are Auto (AI Decide), Prophet (Maximum), Elite (Advanced), Jackal (Fast), and Grunt (Economy). The linked selector specification owns the exact requested display text, task examples and model/effort/route semantics; it supersedes prototype selector names.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 One framework-independent selector is consumed by gateway and code without importing AppKit, gateway runtime, OpenCode or Paseo into the model routing core.
- [ ] #2 Databricks AI Decide v2 request/response data is schema-owned and validated, including typed state, meaningful question/choice instructions and the combined 32 KiB UTF-8 state/questions budget.
- [ ] #3 Eligible registered workspace-accessible models are compared using catalog descriptions, actual priced rates/cache rates, domain-specific ranks/dates, capabilities, separate input/output/context limits and dated latency; unknown metadata is not fabricated.
- [ ] #4 Only hard incompatibilities filter candidates before a compact cross-tier shortlist; obsolete difficulty/capability-class pruning, cost-score-only and collapsed best-rank selection paths are removed.
- [ ] #5 Unknown, unavailable, stale or ineligible router selections fail safely; no recursive routing or duplicate old-plus-new selector requests occur.
- [ ] #6 Authentication, credential refresh, outbound auth application, pricing and shared model contracts reuse their current owning packages; timeout and cancellation propagate.
- [ ] #7 One-call decisions expose service-reported confidence, actual returned explanation or absence, selected model and distinct preparation/router timings without treating confidence as task-success probability.
- [ ] #8 Caller-supplied objectives support automatic, quality-first/maximum, advanced engineering, low-latency and economy preferences plus affinity/switching guidance; model/effort/route combinations are validated against supported catalog/runtime capabilities without themed UI policy or OpenCode/Paseo dependencies in the core.
- [ ] #9 All affected gateway callers, public contracts, schemas, tests, generated exports/bindings/help/docs are updated in lockstep; obsolete APIs and duplicate implementations are removed.
- [ ] #10 Deterministic boundary tests cover candidate exclusions, UTF-8 budget, validated choice, stale access, abort/timeout, missing metadata and gateway call correlation without a new comparison campaign.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
