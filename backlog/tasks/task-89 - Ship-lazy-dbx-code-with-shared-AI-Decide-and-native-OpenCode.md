---
id: TASK-89
title: Ship lazy dbx code with shared AI Decide and native OpenCode
status: In Progress
assignee: []
created_date: '2026-12-11T22:58:22Z'
updated_date: '2026-12-11T23:23:46Z'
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
priority: high
type: feature
ordinal: 17000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Users need Databricks intelligent model selection in a full native coding session, independently of Lakebrain/Paseo, without requiring the model gateway or rebuilding tools/history/compaction. Existing Lakebrain experiments already establish a working minimal direct REST and Unified Responses path; the complete research and prototype snapshots are linked so execution does not restart discovery.

Latest user direction: directly replace the gateway AI Decide implementation with the shared core; do not preserve legacy routing behavior behind a migration flag or run old and new routers in tandem. Leave new comparison/benchmark campaigns out of this work. Historical measurements and failures are supporting evidence, not delivery gates. Track remaining functionality and native safety regressions explicitly.

Ownership: model owns shared selection; code owns lazily acquired OpenCode runtime/config/plugin, consolidated dbx CLI owns command orchestration; Lakebrain only consumes the published capability for Paseo. No app launches, service restarts, releases or deployment are part of creating these records. All records remain unimplemented Backlog work.

The public OpenCode AI Decide selectors are Auto (AI Decide), Prophet (Maximum), Elite (Advanced), Jackal (Fast), and Grunt (Economy). The linked selector specification owns the exact requested display text, task examples and model/effort/route semantics; it supersedes prototype selector names.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 Shared routing, managed code/OpenCode integration, native hardening and Lakebrain consumption have linked ownership and recorded validation through their dependent tasks.
- [ ] #2 The code capability works independently of Lakebrain/Paseo and does not start or require model-gateway.
- [ ] #3 The gateway uses the shared selector directly with obsolete AI Decide policy/implementation removed; no legacy-mode rollout or old-plus-new selection calls remain.
- [ ] #4 New comparison campaigns are not acceptance or release gates, and no savings/quality-equivalence claims are inferred from the archived small-sample measurements.
- [ ] #5 Installation/configuration, verified behavior, documented limitations and remaining user acceptance are accurately recorded without claiming the historical prototype is a released package.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
