---
id: doc-386
title: OpenCode AI Decide selector modes and task examples
type: specification
created_date: '2026-12-11T23:04:04Z'
updated_date: '2026-12-12T02:28:55Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - selector-modes
  - specification
---
# OpenCode AI Decide selector modes and task examples

## Authority

User-approved mode names, settings and OpenCode descriptions, recorded December 11, 2026. This specification supersedes the prototype's public fast/economy/deep and family-specific selector names. The user supplied the display text below; task examples and policy interpretation are implementation guidance, not measured model-quality guarantees. TASK-89.2 implements these selectors in the native @dbx-tools/code plugin and exposes them through the lazy dbx code launcher.

## Exact selector metadata

| Mode | Setting | OpenCode description | Virtual model ID |
|---|---|---|---|
| **Auto** | AI Decide | Chooses the right model, reasoning effort, and route for each expedition. | `databricks/auto` |
| **Prophet** | Maximum | High-council reasoning for the hardest missions, prioritizing quality over speed and cost. | `databricks/prophet` |
| **Elite** | Advanced | Battle-proven coding for complex implementation, architecture, and review. | `databricks/elite` |
| **Jackal** | Fast | A quick, sharp scout for focused questions, searches, and small changes. | `databricks/jackal` |
| **Grunt** | Economy | Low-cost frontline support for simple, repetitive, and routine tasks. | `databricks/grunt` |

Use these exact names, setting labels and descriptions wherever OpenCode's supported model discovery/configuration surface exposes them. These are five virtual models within the single Databricks provider, alongside explicitly selectable real models. They are routing policies, not separate agents, provider transports or permission profiles. The underlying model can change as the live catalog and availability change. The IDs are registered by the shipped OpenCode plugin and covered by deterministic registry tests.

## Task examples

### Auto - AI Decide

Default when the user wants selection handled for them. Evaluate the current request together with the actual conversation, work already established, operation, context budget, model affinity and failure consequences.

- "Continue" or "implement it" after a discussion: recover the agreed scope before choosing model and effort; a short message can resume substantial work.
- "Find the failing tests, fix the cause, and run the relevant checks": select for the actual failure rather than the prompt's length.
- "Start with options, then build the one we choose": adjust between exploratory and implementation turns while retaining affinity through each tool loop.
- A normal dbx-tools session moving from a focused symbol lookup to a cross-package change and then a short completion summary.

Auto may choose a low-cost model for a bounded task or a strong model for difficult work. Its primary-agent affinity should not be lost merely because a separate title or summary operation uses a cheaper model.

### Prophet - Maximum

Quality-first selection for unresolved, high-consequence work. Prefer the strongest suitable model and its supported high-reasoning configuration; speed and cost are secondary.

- Architect the shared AI Decide core plus independently installed OpenCode capability, reconciling credential refresh, native tools/MCPs, session affinity, context limits and compaction without an inference proxy.
- Design a mass refactor when ownership and boundaries are still disputed: choose the target architecture, trace compatibility risks and plan a lockstep change across schemas, callers, tests and generators.
- Diagnose an intermittent concurrency or cancellation failure spanning tool execution, model switching and retries where a mistaken fix could duplicate an external side effect.
- Review a production-critical auth or data migration for failure modes, recovery, identity boundaries and hidden assumptions.
- Brainstorm fundamentally different architectures for a hard problem, challenge each option and select a justified design rather than only listing ideas.

A small patch can still merit Prophet when the reasoning or failure consequences are difficult. Maximum is a quality objective, not a promise that every registered model accepts a literal `max` parameter, an unlimited budget or multiple hidden inference calls.

### Elite - Advanced

Capable engineering for complex, reasonably scoped work. Balance implementation quality with execution efficiency after the important design constraints are known.

- Execute a broad mechanical or moderately complex refactor with a settled design, updating every in-repository caller, schema import, test and generated artifact in lockstep.
- Replace the gateway's AI Decide implementation with the agreed shared selector and wire the new consumer through existing auth and catalog owners.
- Design an easier solution using known owning libraries and documented extension points, such as a new CLI command reusing existing lifecycle and schema components.
- Implement a multi-file feature, fix a bounded cross-package bug or conduct a substantial code review with tests and actionable changes.
- Brainstorm practical implementation options for a feature with clear constraints, then produce an executable plan.

A large diff does not automatically require Prophet. Architectural uncertainty, coupled state and consequences matter more than file count alone.

### Jackal - Fast

Optimize useful response latency for focused work, while keeping required tools and context. Consider total task time, not only catalog first-token latency or unit price.

- Find the current owner of a symbol, option, endpoint or schema and report the relevant paths.
- Explain one function, error message, test failure or short diff.
- Make a small localized bug fix with a clear expected behavior and run its focused test.
- Sketch a straightforward solution or quickly brainstorm a few naming, API-shape or implementation options.
- Search configured MCP sources or the repository for a focused answer without turning the operation into a broad audit.

Search and MCP access remain native and unrestricted by this mode. Escalate selection or surface uncertainty when the request turns out to require broader reasoning or context.

### Grunt - Economy

Optimize cost for low-stakes, bounded and routine work. Examples assume required information is already present or straightforward to obtain.

- Name or rename a conversation from its latest user objective.
- Produce a quick, disposable summary of a short exchange, known diff or recent test output.
- Extract a short action list or turn supplied notes into a compact checklist.
- Suggest branch names, commit subjects or labels from provided facts.
- Apply a clearly specified repetitive text change or routine documentation adjustment, preserving meaning and using the native agent's ordinary tools.

Do not treat a cheap quick summary as equivalent to durable engineering-state compaction. The imported native compaction probes lost exact fields with a cheap summarizer. Long-context, state-critical compaction keeps OpenCode's native compaction policy and explicit `agents.compaction.model`; choosing Grunt for the primary session must not silently override that setting.

## Routing semantics and configuration ownership

- Define mode IDs, display names, setting labels, exact descriptions and selection objectives once in the existing owning contract/configuration surface. OpenCode registration, CLI output, routing telemetry, documentation/examples and Lakebrain discovery consume that owner. Do not create parallel mode tables or a second classifier in Lakebrain or the gateway.
- Keep presentation names separate from framework-independent routing objectives. Shared AI Decide receives the selected objective, current context, eligible catalog choices and affinity guidance. It must not require OpenCode/Paseo imports or hardcoded themed names to make decisions.
- Mode objectives express preferences over a hard-compatible cross-tier shortlist; do not restore the old preliminary difficulty/capability-class pruning. Context size, tools, modalities, availability, explicit family constraints and user cost limits remain genuine eligibility constraints.
- AI Decide selects among explicit valid model/configuration choices or another verified bounded mechanism. A reasoning effort must be supported by the selected model and the actual Responses transport. Validate model, effort and route together; reject unsupported returned combinations. Do not invent an AI Decide wire schema or Responses parameter merely to implement this description.
- In this integration, route means the compatible registered Databricks inference configuration. All inference remains direct Unified Responses under the single Databricks provider. No automatic switching into native Codex/Claude providers, separate inference proxy or provider-level override is introduced.
- Family restriction, when requested, is a separate policy/configuration constraint using the same mode definitions. Do not keep the superseded auto-gpt/auto-claude selector names as extra primary modes or add legacy aliases solely for prototype compatibility. Explicit real-model selections continue to bypass AI Decide.
- Model/effort changes happen at safe native resolution boundaries. Retain adaptive session/child affinity through tool loops, account for cache-loss/switching cost and never interrupt a partially streamed tool call to change modes.
- Auxiliary generation such as conversation titles may use a configured inexpensive eligible model without paying for a fresh AI Decide request. Reuse the economy objective, but preserve native operation-specific and explicit compaction settings; no duplicate compaction setting is added.
- All modes retain ordinary native file access, shell, MCPs, permissions, history and subagents. They do not imply tool allowlists, filesystem sandboxes or new approval restrictions. Existing user, native runtime and OS policies still apply.
- Record requested mode, setting/objective, effective model, effective supported reasoning effort, effective route, returned confidence/explanation when present, routing latency and inference/cache/context metrics through the existing telemetry work. Never fabricate a router explanation or expose hidden chain-of-thought.

## Validation scope

Verify exact metadata propagation, explicit real-model bypass, objective selection, supported model/effort/route validation, mode changes at clean boundaries, operation-specific overrides and unchanged native tool/MCP access with focused deterministic tests and bounded native smoke checks. Examples are guidance, not a required evaluation dataset or a new comparison, savings or noninferiority campaign. Historical evidence remains intact under the main handoff.
