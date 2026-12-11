---
id: doc-85
title: Hypotheses
type: other
created_date: '2026-12-11T22:44:06Z'
updated_date: '2026-12-11T22:47:55Z'
---
# Hypotheses

## H1: Existing instruction delivery does not reliably provide the authoring procedure before deck mutation
- Status: mixed
- Supports if: necessary guidance is missing, truncated, or never invoked before writes.
- Refutes if: the complete relevant procedure reaches the model and is followed before mutation.
- Evidence: [trace](sources/doc-112%20-%20Observed-chat-event-stream.md), [host](sources/doc-91%20-%20Host-integration-at-initial-inspection.md), [installed Mastra](sources/doc-96%20-%20Installed-Mastra-source-evidence.md), [MCP reference](sources/doc-97%20-%20Mastra-MCP-client-instruction-support.md).
- Resolution: forwarding already exists; 729-character native invariants encounter a 512-character default, while detailed skills were guessed by nonexistent names. Actual failed-run provider prompt remains unavailable, so complete absence of instructions is not established.

## H2: Deterministic existing-brand resolution avoids unnecessary generation and root-chat exposure
- Status: supported, with limits
- Supports if: native saved-brand lookup and durable generation APIs permit an authorization-gated branch and compact result.
- Refutes if: generation is necessary for every deck or isolation requires duplicating owner policy.
- Evidence: [trace](sources/doc-112%20-%20Observed-chat-event-stream.md), [owner](sources/doc-111%20-%20Generator-and-slides-owner-findings.md), [Northstar reference](sources/doc-109%20-%20Existing-reusable-reference-design.md).
- Resolution: generator already owns jobs and compact summaries. The supplied lookup had no American Airlines package, so lookup alone would not avoid generation after authorization; the waste is retry/context/application uncertainty. A scratch projection exists but is not production integration.

## H3: Some independent tasks are unnecessarily serialized, but same-deck writes need coordination
- Status: mixed
- Supports if: actual scheduler serializes independent reads while native writes share revision dependencies.
- Refutes if: all serial work is dependent and native storage safely merges arbitrary writes.
- Evidence: [trace](sources/doc-112%20-%20Observed-chat-event-stream.md), [installed Mastra](sources/doc-96%20-%20Installed-Mastra-source-evidence.md), [concurrency reference](sources/doc-99%20-%20Mastra-agent-stream-execution-reference.md), [owner](sources/doc-111%20-%20Generator-and-slides-owner-findings.md).
- Resolution: same-step batching and nested Promise.all already occur. Default approval-aware concurrency can serialize a tool batch, but actual failed-run overlap/latency was not measured. Shared-revision write barriers are required. No blanket speedup claim is justified.

## H4: Native Mastra orchestration supports the solution without another adapter or presentation engine
- Status: supported, version-scoped
- Supports if: public instruction, scoped-tool, skill, workflow and execution primitives cover orchestration.
- Refutes if: required behavior has no public extension point.
- Evidence: [installed Mastra](sources/doc-96%20-%20Installed-Mastra-source-evidence.md), [agent](sources/doc-92%20-%20Mastra-agent-instruction-composition.md), [workflow control](sources/doc-93%20-%20Mastra-workflow-control-flow.md), [packaged skills](sources/doc-110%20-%20Packaged-skills-already-have-an-owner.md).
- Resolution: native primitives exist, but host pass-through for per-agent workflows/skills and target-aware connection configuration must be added. Actual native render/export/brand-application availability remains a fail-closed dependency, not an invitation to recreate it.

## H5: The reference design can be made reusable with packaged skills and existing native assets
- Status: supported by local source; publication unverified
- Supports if: native editable recipes/templates and a package skill-distribution path already exist.
- Refutes if: reference fidelity depends on flattened slides or inaccessible proprietary tooling.
- Evidence: [Northstar](sources/doc-109%20-%20Existing-reusable-reference-design.md), [packaging](sources/doc-110%20-%20Packaged-skills-already-have-an-owner.md).
- Resolution: 24 native slides/876 blocks, 14 components, local template and semantic-brand adapter already exist. Promote a neutral reviewed subset and real skill names; reconcile version drift and exclude customer assets/sharing side effects. This is not a fresh visual review.
