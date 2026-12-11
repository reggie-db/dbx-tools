---
id: doc-80
title: Phase 5 module split review
type: other
created_date: '2026-12-11T22:44:02Z'
updated_date: '2026-12-11T22:47:54Z'
---
# Phase 5 module split review

Status: completed by ownership review on 2026-12-01.

This review remeasured the Phase 5 candidates after Phases 1 through 4. A file
split is useful only when the destination has a cohesive owner and a smaller
interface. Moving code solely to reduce line count would add imports and shared
context without reducing behavior or policy.

| Candidate | Current evidence | Disposition |
| --- | --- | --- |
| `ui/mastra/src/react/mastra-chat.tsx` | The hook is 1,867 lines, but streaming, approvals, history, feedback, and sessions already live in `useChatStream`, `useChatApprovals`, `useChatHistory`, `useChatFeedback`, and `useChatSessions`. The remaining body coordinates their shared refs, queue, active thread, and optimistic sidebar state. | Retain the orchestrator. Extract a new hook only when one of those state groups can expose a narrow independent contract. |
| `appkit-mastra/src/plugin.ts` | Route registration is already grouped into private methods. The class has 192 `this` accesses across setup, lifecycle, configuration, caches, agents, and route handlers. | Retain the route groups in the lifecycle owner. Moving them would require a parallel context object that mirrors private plugin state. |
| `appkit-mastra/src/agents.ts` | Agent construction, code mode, toolkit adaptation, instructions, workspace resolution, approval checks, and model selection share private definition and provider types. | Retain until a capability becomes independently reusable. Phase 6 public-surface pruning should happen before creating more module entry points. |
| `appkit-mastra/src/mlflow.ts` and `telemetry.ts` | The MLflow client behavior is coupled to AppKit identity, Mastra agent spans, experiment permissions, assessment logging, and Databricks trace storage. There is no non-Mastra consumer. | Keep in `appkit-mastra`; a generic Node package would expose Mastra-specific policy as a false shared owner. |
| `projen/src/project-js.ts` | `initProject` is the ordered root synthesis transaction: package discovery, generated-file annotations, ESLint, tag mixins, AppKit wiring, validation, generated source, and release ownership. | Retain one ordered transaction. Existing helpers and components own independently testable policy; splitting the sequence would obscure ordering constraints. |
| `.projenrc.ts` package rules | The large section consists of direct, package-specific Projen configuration callbacks with different dependency and generated-file behavior. | Retain direct Projen configuration until a typed rule schema can represent the callbacks without string-keyed escape hatches. A file-only move would not simplify the configuration model. |
| `shared/core/src/object.ts` coercion functions | Coercion shares the module's value predicates, serialization vocabulary, and public object/value surface. | Retain one value-utility owner. Phase 6 removes unused exports before reconsidering a new public `coerce` namespace. |
| Listed 100-200 line functions | The functions are single auth, encoding, ranking, or conversation transactions with local error and cleanup paths. | Retain. Extract only a separately testable policy owner, not control-flow fragments. |

No source files were split in this phase. The review rejects line count as a
sufficient ownership boundary and prevents new barrels or context mirrors that
would make the repository harder to change.
