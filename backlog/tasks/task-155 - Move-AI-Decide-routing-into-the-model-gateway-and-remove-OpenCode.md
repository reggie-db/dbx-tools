---
id: TASK-155
title: Move AI Decide routing into the model gateway and remove OpenCode
status: In Review
assignee:
  - '@claude'
created_date: '2026-12-30T11:41:41Z'
updated_date: '2026-12-30T13:00:57Z'
labels: []
dependencies: []
priority: high
type: refactor
ordinal: 22000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
AI Decide routing policy (affinity, ranked failover, waits, budgets, router-profile failover, activity evidence, upgrades, events) lives in @dbx-tools/opencode-ai-decide, while the model gateway exposes one ai-decide virtual model with none of it. The gateway also has separate execution paths for concrete models, rate-limit chains and Smart Router. Make the gateway the single owner of AI Decide routing, retries, fallbacks and rate limits for every strategy, expose ai-decide-<auto|tier> virtual models everywhere, align Smart Router with the shared Unity Gateway ucode.smart_routing client that Genie Code is adopting, and remove the three OpenCode packages. Approved plan: /Users/reggie.pierce/.claude/plans/im-starting-to-think-reflective-dongarra.md
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 OpenCode packages and the dbx opencode command are removed with no remaining in-repo callers
- [x] #2 Gateway, Mastra, UI, demo and Genie Code use ai-decide-auto/frontier/advanced/fast/economy ids; the ai-decide id and objective header are gone
- [x] #3 Every routing strategy runs through one failover executor with profile fallback, cooldowns, bounded retries and route.moved events
- [x] #4 AI Decide decisions record presented context, choice and explanation, are owner-scoped, expire by TTL and are served by session routes
- [x] #5 Smart Router matches the recorded shared-client reference (router name, config.smart_router, attribution headers, retries, fail-open, per-agent pinning)
- [x] #6 All new tunables are flat schema fields resolved through configUtils and cli-args
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Full build: unit 2935+114, Python 126, compile, format, generated-source and docs lanes pass; ESLint had one curly error and import-order warnings, fixed with eslint --fix (final lint rerun skipped at user request). Live gateway, dbx genie and Phoenix checks are pending; Genie Code v0.6.0 live capture is blocked by interactive onboarding.

Integrating the complete e762d7171 branch into main alongside slides 0.1.14 at user request. Conflicts are limited to generated workspace graph and Python bindings; regenerating from the combined source owners. Will rerun lint, focused tests, builds and feasible live gateway checks before the combined demo deployment.

User deferred live deployment and live checks during integration. Finish local validation and commit/push; retain pending live gateway, Genie Code onboarding, and Phoenix evidence as follow-up rather than treating them as passed.

Merged e762d7171 with slides 0.1.14 through owner-backed Projen synthesis; generated conflicts resolved by regeneration, install/frozen install and lockfile checks pass. Combined build compiled and passed Python, Vitest, docs, format, generated-source and lint; one merged slides dependency-policy test failure was fixed and 30 focused tests plus full Bun unit lane pass on rerun. No live gateway, Genie, Phoenix or updated demo deployment per user deferral. No dbx-tools release.

Combined source rerun: bun run build succeeded after the dependency-policy exception; 2957 Bun tests passed (1 skipped), 114 serial Bun tests passed, Python 126 passed, Vitest groups passed, and compile, ESLint, format, generated-source, docs and post-compile succeeded. Repository-wide slop:review passed. version:check, lockfile check and docs:link-check (310 generated pages) passed. Live requests and demo redeployment remain explicitly deferred.
<!-- SECTION:NOTES:END -->
