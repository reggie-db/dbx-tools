---
id: decision-3
title: Keep task-aware Auto routing and recommend Advanced or Frontier for planning
date: '2026-12-15T18:01:18Z'
status: accepted
---
## Context

<!-- SECTION:CONTEXT:BEGIN -->
TASK-115 corrects a recorded routing error: Opus had 48% aggregate support across five efforts while GLM-5.3 Flash had 31% across three. Deterministic replay now picks Opus, and tests cover uncertainty safeguards, local task scope, and upward-only upgrades. These are selection-correctness results, not measured answer-quality or cost savings. No production cost/quality experiment justifies a blanket capability floor.
<!-- SECTION:CONTEXT:END -->

## Decision

<!-- SECTION:DECISION:BEGIN -->
Do not impose a primary coding-turn capability floor in this change. Preserve explicit group selectors and bounded-task choices; leave auxiliary requests unchanged. Recommend Advanced or Frontier for planning because it requires reasoning about scope, dependencies and verification, even if the implementation later becomes bounded. Auto receives this guidance. Use explicit selectors or the once-per-turn upgrade when a stronger model is required.
<!-- SECTION:DECISION:END -->

## Consequences

<!-- SECTION:CONSEQUENCES:BEGIN -->
Bounded primary work can still use Economy or Fast; all primary turns avoid an unconditional cost increase. Planning guidance is advisory under Auto rather than a hard guarantee. Cost and end-to-end quality remain unmeasured; revisit a default floor only with comparable routed-turn cost, recovery and completion evidence.
<!-- SECTION:CONSEQUENCES:END -->

## Alternatives

<!-- SECTION:ALTERNATIVES:BEGIN -->
A default-on Advanced floor would eliminate cheap primary routes without measured cost justification. An opt-in floor adds policy surface before the corrected selector has production evidence. Explicit Advanced/Frontier selectors already provide a user-controlled floor.
<!-- SECTION:ALTERNATIVES:END -->

