---
id: doc-92
title: Mastra agent instruction composition
type: other
created_date: '2026-12-11T22:44:10Z'
updated_date: '2026-12-11T22:47:57Z'
---
---
source_id: mastra-agent
title: Mastra Agent reference
author_or_publisher: Mastra
source_type: documentation
evidence_level: primary
independence_group: mastra
url_or_path: https://mastra.ai/reference/agents/agent
published_or_updated: undated
accessed: 2026-12-09
credibility_score: 5
recency_score: 5
relevance_score: 4
---

# Mastra agent instruction composition

## Key evidence
Mastra supports request-context-aware instructions and on-demand skills. Current host already composes request-aware agent instructions and tool/skill search. This permits a short host-owned routing contract but does not justify copying owner manuals into every system prompt.

## Claim effects
Supports H4 and an agent-or-hybrid orchestration option.

## Limitations
The trace does not expose the final model system prompt, and a named skill must actually exist and be discoverable to be useful.

## Score rationale
Credibility 5: direct first-party specification, documentation, or reproducible source inspection. Recency is based on access and comparison to the installed or checked-out version, not an assumed publication date. Relevance follows the exact instruction, orchestration, target, or brand question; discovery-only sources are not substantive corroboration.

## Follow-up
Recheck the named public API and installed source after dependency or native-service upgrades; verify actual request-context and durable execution behavior in focused regression tests.
