---
id: doc-248
title: predictable-deck-generation - proposal
type: other
created_date: '2026-12-11T22:46:04Z'
updated_date: '2026-12-23T18:08:45Z'
---
> Imported supporting material for [TASK-5](../../../../../archive/tasks/task-5%20-%20Predictable-deck-generation.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

The current slides integration can produce a useful deck, but the supplied run spent unnecessary turns guessing skill names, discovering tools and recovering from target/schema confusion. Make the successful Northstar authoring approach available as packaged skills and concrete batching examples so Mastra can reach a comparably composed, editable deck with fewer false starts.

## What Changes

- Ship a concise `dbx-tools-slides` skill and on-demand references through the existing package skill-mount mechanism, available to plugin consumers and enabled in the demo.
- Preserve complete short trusted MCP guidance instead of silently truncating it, and direct the model to actual installed skill names and native owner references.
- Teach reuse of the existing Northstar editorial template/component approach: choose layouts by information relationship, preserve native editable objects, use consistent type/grid/spacing, and apply brand-specific surface pairings.
- Include concrete, validated batching examples for independent discovery/research/reads, native per-slide mutation batching, ordered revisions and a final verification barrier.
- Teach lookup-first brand reuse and use the existing generator workflow only when generation is authorized. Keep generated image blobs out of routine root-chat discovery where existing compact metadata suffices.
- Include minimal guardrails for explicit target confirmation, canonical tool inputs, unrelated-deck preservation, source-backed content and honest final-deck verification.
- Validate the published skill-consumer path and compare a controlled authoring run against the supplied baseline; distinguish call counts, measured latency and output quality.

## Capabilities

### New Capabilities

- `deck-authoring-orchestration`: Defines the skill-guided procedure and examples for predictable native-tool deck authoring. It does not require a new orchestration engine, workflow or specialist agent.

### Modified Capabilities

None.

## Impact

- Primarily `@dbx-tools/appkit-slides` packaged skills, the owning Projen package declaration, demo skill configuration, focused consumer tests and package documentation.
- A small native MCP instruction-length configuration/test change if needed to deliver the existing trusted guidance completely.
- Reuses current Mastra skill/search/code-mode APIs, generator workflow and native slides actions/templates. No new dependencies, agents, workflow platform, brand schema or presentation engine are required.
- Northstar methods and existing reusable assets inform the guidance; do not ship customer facts, unauthorized artwork/fonts, local paths or scratch sharing behavior.
- Focused evidence is retained in the research bundle: [trace](../../../../../docs/research/predictable-deck-generation/sources/doc-112%20-%20Observed-chat-event-stream.md), [packaged skills](../../../../../docs/research/predictable-deck-generation/sources/doc-110%20-%20Packaged-skills-already-have-an-owner.md) and [Northstar methods](../../../../../docs/research/predictable-deck-generation/sources/doc-109%20-%20Existing-reusable-reference-design.md). Implementation was subsequently authorized after release v0.11.50; see the task checklist for verified progress.
