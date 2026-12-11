---
id: doc-86
title: Predictable deck generation
type: other
created_date: '2026-12-11T22:44:06Z'
updated_date: '2026-12-11T22:58:29Z'
---
---
topic: predictable-deck-generation
status: settled
updated: 2026-12-10
---

# Predictable deck generation

## Question

How should packaged skills, native Mastra orchestration, brand resolution and dependency-aware concurrency reduce false starts while preserving reference-quality editable decks?

## Current answer

Native dbx-slides now owns the authoring skill tree and exposes it through the
MCP Skills extension. Use shared Mastra metadata discovery and lazy verified
reads rather than the earlier packaged `dbx-tools-slides` snapshot. The
[slides guide](../../../../packages/js/node/appkit-slides/README.md) describes the
current integration.

The research and implementation evaluation below retain historical evidence for
the earlier packaged-skill approach. That distribution decision is superseded;
its reported measurements are not validation of the new runtime integration.

As of December 10, 2026, the host migration and shared skill tools are implemented.
`@dbx-tools/slides@0.1.0` installs through the configured registry. Native Skills
extension, durable/deferred agent and managed-runtime boundary tests pass.
An isolated native-runtime smoke verified deck listing, editor HTML and three
assets, six standard-extension skills, and verified entrypoint and supporting-file
reads. These checks establish integration behavior, not deck-generation quality.

## Pages

- [Plan](doc-88%20-%20Research-plan-predictable-deck-generation.md)
- [Hypotheses](doc-85%20-%20Hypotheses.md)
- [Evidence matrix](doc-84%20-%20Evidence-matrix.md)
- [Counter-evidence](doc-82%20-%20Counter-evidence-pass.md)
- [Synthesis](doc-113%20-%20Synthesis-predictable-deck-generation.md)
- [Refresh targets](doc-89%20-%20Refresh-targets.md)
- [Log](doc-87%20-%20Log.md)
- [Implementation evaluation](doc-83%20-%20Implementation-evaluation.md)

## Informs

- [OpenSpec proposal](../../../archive/docs/work/changes/predictable-deck-generation/doc-248%20-%20predictable-deck-generation-proposal.md)
- [Design](../../../archive/docs/work/changes/predictable-deck-generation/doc-247%20-%20predictable-deck-generation-design.md)
- [Implementation tasks](../../../archive/docs/work/changes/predictable-deck-generation/doc-250%20-%20predictable-deck-generation-tasks.md)
