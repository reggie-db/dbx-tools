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
[slides guide](../../../packages/js/node/appkit-slides/README.md) describes the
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

- [Plan](plan.md)
- [Hypotheses](hypotheses.md)
- [Evidence matrix](evidence-matrix.md)
- [Counter-evidence](counter-evidence.md)
- [Synthesis](synthesis.md)
- [Refresh targets](refresh-targets.md)
- [Log](log.md)
- [Implementation evaluation](evaluation.md)

## Informs

- [OpenSpec proposal](../../../openspec/changes/predictable-deck-generation/proposal.md)
- [Design](../../../openspec/changes/predictable-deck-generation/design.md)
- [Implementation tasks](../../../openspec/changes/predictable-deck-generation/tasks.md)
