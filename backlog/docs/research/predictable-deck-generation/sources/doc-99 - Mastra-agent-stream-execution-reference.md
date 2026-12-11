---
id: doc-99
title: Mastra agent stream execution reference
type: other
created_date: '2026-12-11T22:44:15Z'
updated_date: '2026-12-11T22:47:59Z'
---
---
source_id: mastra-stream
title: Mastra agent stream execution reference
author_or_publisher: Mastra
source_type: documentation
evidence_level: primary
independence_group: mastra
url_or_path: https://mastra.ai/reference/streaming/agents/stream.md
published_or_updated: undated
accessed: 2026-12-09
credibility_score: 5
recency_score: 5
relevance_score: 4
---

# Mastra agent stream execution reference

## Key evidence
Installed options support toolCallConcurrency and eagerToolExecution. The called strategy waits for the full emitted call set and conflicts with explicit eager execution in durable agents. Website defaults are not proof of current host configuration.

## Claim effects
Supports H4 and qualifies H3: supported native orchestration does not establish observed concurrency or a speedup.

## Limitations
Documentation and installed source are one independence family. Current website may be newer than installed core 1.86.0. Public web tool returned no content during research; researcher retrieved official Markdown directly and compared with installed declarations/runtime. No runtime replay was performed.

## Score rationale
Credibility 5: direct first-party specification, documentation, or reproducible source inspection. Recency is based on access and comparison to the installed or checked-out version, not an assumed publication date. Relevance follows the exact instruction, orchestration, target, or brand question; discovery-only sources are not substantive corroboration.

## Follow-up
Recheck the named public API and installed source after dependency or native-service upgrades; verify actual request-context and durable execution behavior in focused regression tests.
