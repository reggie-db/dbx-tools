---
id: doc-107
title: MCP initialization instructions
type: other
created_date: '2026-12-11T22:44:21Z'
updated_date: '2026-12-11T22:48:00Z'
---
---
source_id: mcp-lifecycle
title: Model Context Protocol lifecycle specification 2025-06-18
author_or_publisher: Model Context Protocol
source_type: specification
evidence_level: primary
independence_group: model-context-protocol
url_or_path: https://modelcontextprotocol.io/specification/2025-06-18/basic/lifecycle
published_or_updated: 2025-06-18
accessed: 2026-12-09
credibility_score: 5
recency_score: 4
relevance_score: 4
---

# MCP initialization instructions

## Key evidence
The server may return optional instructions during initialization. The protocol does not require a client to forward those strings into a model prompt; that is Mastra-specific behavior.

## Limitations
This is a protocol contract, not evidence of current Mastra or deployed slides runtime behavior.

## Score rationale
Credibility 5: direct first-party specification, documentation, or reproducible source inspection. Recency is based on access and comparison to the installed or checked-out version, not an assumed publication date. Relevance follows the exact instruction, orchestration, target, or brand question; discovery-only sources are not substantive corroboration.

## Follow-up
Recheck the named public API and installed source after dependency or native-service upgrades; verify actual request-context and durable execution behavior in focused regression tests.
