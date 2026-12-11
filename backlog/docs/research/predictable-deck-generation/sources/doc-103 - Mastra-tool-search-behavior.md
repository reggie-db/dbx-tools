---
id: doc-103
title: Mastra tool search behavior
type: other
created_date: '2026-12-11T22:44:19Z'
updated_date: '2026-12-11T22:48:00Z'
---
---
source_id: mastra-tool-search
title: Mastra ToolSearchProcessor reference
author_or_publisher: Mastra
source_type: documentation
evidence_level: primary
independence_group: mastra
url_or_path: https://mastra.ai/reference/processors/tool-search-processor
published_or_updated: undated
accessed: 2026-12-09
credibility_score: 5
recency_score: 5
relevance_score: 4
---

# Mastra tool search behavior

## Key evidence
Current host uses deferred tool search with catalog injection and `autoLoad:false`. Deferred executable schemas do not inherently suppress the separately collected forwarded server guidance, but the trace shows repeated search/load calls and guessed missing skills.

## Limitations
Documentation and installed source share one publisher and are not independent corroboration. Tool-search behavior alone does not solve MCP target rebinding.

## Score rationale
Credibility 5: direct first-party specification, documentation, or reproducible source inspection. Recency is based on access and comparison to the installed or checked-out version, not an assumed publication date. Relevance follows the exact instruction, orchestration, target, or brand question; discovery-only sources are not substantive corroboration.

## Follow-up
Recheck the named public API and installed source after dependency or native-service upgrades; verify actual request-context and durable execution behavior in focused regression tests.
