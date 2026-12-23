---
id: TASK-89.1
title: Replace gateway AI Decide with the shared catalog-backed selector
status: Done
assignee: []
created_date: '2026-12-11T22:58:22Z'
updated_date: '2026-12-23T18:08:36Z'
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
  - backlog/archive/tasks/task-2 - Add-rate-limit-model-chains.md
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
modified_files:
  - packages/js/node/model/src/ai-decide.ts
  - packages/js/node/model/test/ai-decide.test.ts
  - packages/js/node/appkit-model-gateway/src/ai-decide.ts
  - packages/js/node/appkit-model-gateway/src/gateway.ts
  - packages/js/node/appkit-model-gateway/src/translation.ts
  - packages/js/node/appkit-model-gateway/test/ai-decide.test.ts
  - packages/js/node/appkit-model-gateway/test/gateway-events.test.ts
  - packages/js/node/appkit-model-gateway/test/translation.test.ts
  - packages/js/node/appkit-mastra/src/model.ts
  - packages/js/node/appkit-mastra/src/_step-budget.ts
  - packages/js/shared/model/src/ai-decide.ts
  - packages/js/shared/model-gateway/src/ai-decide.ts
  - packages/js/shared/mastra/src/wire.ts
  - packages/js/ui/mastra/src/support/mastra-client.ts
  - projenrc/packages/node.ts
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
- [x] #1 One framework-independent selector is consumed by gateway and code without importing AppKit, gateway runtime, OpenCode or Paseo into the model routing core.
- [x] #2 Databricks AI Decide v2 request/response data is schema-owned and validated, including typed state, meaningful question/choice instructions and the combined 32 KiB UTF-8 state/questions budget.
- [x] #3 Eligible registered workspace-accessible models are compared using catalog descriptions, actual priced rates/cache rates, domain-specific ranks/dates, capabilities, separate input/output/context limits and dated latency; unknown metadata is not fabricated.
- [x] #4 Only hard incompatibilities filter candidates before a compact cross-tier shortlist; obsolete difficulty/capability-class pruning, cost-score-only and collapsed best-rank selection paths are removed.
- [x] #5 Unknown, unavailable, stale or ineligible router selections fail safely; no recursive routing or duplicate old-plus-new selector requests occur.
- [x] #6 Authentication, credential refresh, outbound auth application, pricing and shared model contracts reuse their current owning packages; timeout and cancellation propagate.
- [x] #7 One-call decisions expose service-reported confidence, actual returned explanation or absence, selected model and distinct preparation/router timings without treating confidence as task-success probability.
- [x] #8 Caller-supplied objectives support automatic, quality-first/maximum, advanced engineering, low-latency and economy preferences plus affinity/switching guidance; model/effort/route combinations are validated against supported catalog/runtime capabilities without themed UI policy or OpenCode/Paseo dependencies in the core.
- [x] #9 All affected gateway callers, public contracts, schemas, tests, generated exports/bindings/help/docs are updated in lockstep; obsolete APIs and duplicate implementations are removed.
- [x] #10 Deterministic boundary tests cover candidate exclusions, UTF-8 budget, validated choice, stale access, abort/timeout, missing metadata and gateway call correlation without a new comparison campaign.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Inspect the current model catalog, metadata, protocol decoder, AI Decide gateway, authentication, fallback, retry, and event owners against the accepted decision, preserving the existing package dependency direction and avoiding a model -> model-protocol cycle.
2. Reuse the protocol-owned decodeGatewayRequest(protocol, body) boundary to normalize OpenAI Chat, Anthropic Messages, and OpenAI Responses requests into canonical AI SDK ModelMessage[] input, with a fast path for already-decoded input where available; do not round-trip requests through Responses wire JSON.
3. Build a dedicated bounded, privacy-aware AI Decide projection from the decoded messages without mutating the inference request. Correct UTF-8 byte-versus-token accounting, initial excerpts_truncated detection, nested Anthropic tool-block handling, and the combined 32 KiB state/questions limit.
4. Adopt the installed AI SDK experimental_decide and Experimental_DecisionModelV4 abstraction through a Databricks AI Decide v2 adapter rather than retaining generic SmartRouterContextBuilder shape guessing or parallel decision validation/retry policy. Map AI SDK JSON value to Databricks data, AI SDK boolean to Databricks noul, and Databricks confidence/explanation to provider metadata; preserve authenticated REST, version metadata, errors, abort/cancellation, and one physical router call with maxRetries: 0 unless the existing retry owner explicitly authorizes otherwise.
5. Run AI Decide on the bounded projection, then discard it for direct routes or reuse the already-decoded canonical messages for AI SDK translation routes when practical. In every case, continue inference with the untouched original request body and remove obsolete duplicate routing policy and APIs.
6. Update all callers, schemas, generated exports/bindings, documentation, and deterministic tests. Cover all three protocols, nested Claude tool blocks, Codex Responses reasoning/tool items, unchanged original bodies, UTF-8 truncation boundaries, validated choices, stale access, abort/timeout, missing metadata, exactly one router call, gateway correlation, and direct versus translated routes.
7. Run focused package tests and typechecks, owner-driven generation, and relevant documentation validation; record evidence and complete TASK-89.1 before starting TASK-89.2.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Implemented the shared selector in @dbx-tools/model with schema-owned AI Decide v2 state, questions, responses, the AI SDK Experimental_DecisionModelV4 adapter, experimental_decide, maxRetries: 0, authenticated fetchWorkspace transport, cancellation, timeout, confidence, explanation, and exact 32 KiB UTF-8 accounting.

Gateway and Mastra callers now use the shared selector. Chat, Claude Messages, and Responses normalize through decodeGatewayRequest. The gateway decodes once, passes canonical ModelMessage[] to AI Decide, discards the bounded routing projection, reuses the same messages only for an AI SDK translation route, and continues direct routes from the request body. Native callers use source: messages without a wire conversion or message copy. The current user request is excluded from the retained history projection so it is not duplicated.

Candidate handling retains workspace eligibility, catalog descriptions, priced input/output/cache rates, dated domain ranks and latency, capabilities, separate limits, supported efforts, caller routes, safe stale-selection validation, and one-call observations. The old complexity classifier, model-class pruning, SmartRouterContextBuilder dependency, cost-score-only projection, and gateway-owned duplicate adapter were removed.

Acceptance criterion 1 spans this task and dependent TASK-89.2. For TASK-89.1, the verified boundary is the framework-independent selector, gateway consumption, and the tested source: messages fast path that TASK-89.2 will consume. The actual dbx code package and OpenCode plugin remain owned by TASK-89.2.

Validation passed: @dbx-tools/model compile and 109 tests; @dbx-tools/appkit-model-gateway compile and 162 tests; @dbx-tools/appkit-mastra compile and 431 tests; @dbx-tools/ui-mastra compile and 308 tests; focused AI Decide/message-reuse tests; docs source/README/policy/link checks; format check; Python binding/runtime freshness checks; git diff check. bun run slop:review reported pass with no failed or warned files, while logging read-only database diagnostics for four existing Python documentation scripts. No release, deployment, restart, or application launch was performed.

Release confirmation on December 12, 2026: the shared selector shipped in v0.11.61. GitHub Actions workflow 48948927909 completed successfully, including public npm and PyPI artifact verification.
<!-- SECTION:NOTES:END -->

## Comments

<!-- COMMENTS:BEGIN -->
author: codex
created: 2026-12-11T23:42:45Z

---

Plan refined after reviewing protocol normalization and the installed AI SDK decision-model API. The implementation should normalize known gateway protocols once into ModelMessage[], create a disposable bounded AI Decide projection, and preserve the untouched original body for inference.

---
<!-- COMMENTS:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Moved AI Decide into the framework-independent model owner and replaced the gateway-specific router with one catalog-backed AI SDK decision model. Gateway protocols now normalize once into canonical ModelMessage[] for routing, reuse those messages only when an AI SDK translation is required, and keep the disposable decision projection out of inference. Direct routes continue from the request body. The selector preserves authenticated Databricks AI Decide v2 calls, exact UTF-8 budgeting, hard eligibility, cross-tier comparison, model/effort/route validation, cancellation, confidence, explanation, and timing observations. Mastra, shared contracts, UI request wiring, generated exports/bindings, package documentation, and deterministic tests were updated in lockstep. TASK-89.2 owns the concrete dbx code and OpenCode consumer of the verified source: messages fast path.
<!-- SECTION:FINAL_SUMMARY:END -->
