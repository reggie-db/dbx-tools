---
id: doc-100
title: Mastra subagents guide
type: other
created_date: '2026-12-11T22:44:16Z'
updated_date: '2026-12-11T22:47:59Z'
---
---
source_id: mastra-subagents
title: Mastra subagents guide
author_or_publisher: Mastra
source_type: documentation
evidence_level: primary
independence_group: mastra
url_or_path: https://mastra.ai/docs/subagents.md
published_or_updated: undated
accessed: 2026-12-09
credibility_score: 5
recency_score: 5
relevance_score: 4
---

# Mastra subagents guide

## Key evidence
Native agents can compose subagents and workflows. Current dbx-tools per-agent definition omits those native fields, so a design cannot assume that registered top-level chat agents are invokable subagents.

## Claim effects
Supports H4 and qualifies H3: supported native orchestration does not establish observed concurrency or a speedup.

## Limitations
Documentation and installed source are one independence family. Current website may be newer than installed core 1.86.0. Public web tool returned no content during research; researcher retrieved official Markdown directly and compared with installed declarations/runtime. No runtime replay was performed.

## Score rationale
Credibility 5: direct first-party specification, documentation, or reproducible source inspection. Recency is based on access and comparison to the installed or checked-out version, not an assumed publication date. Relevance follows the exact instruction, orchestration, target, or brand question; discovery-only sources are not substantive corroboration.

## Follow-up
Recheck the named public API and installed source after dependency or native-service upgrades; verify actual request-context and durable execution behavior in focused regression tests.
