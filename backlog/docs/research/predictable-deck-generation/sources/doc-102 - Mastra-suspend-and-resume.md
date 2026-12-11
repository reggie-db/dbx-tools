---
id: doc-102
title: Mastra suspend and resume
type: other
created_date: '2026-12-11T22:44:18Z'
updated_date: '2026-12-11T22:47:59Z'
---
---
source_id: mastra-suspend-resume
title: Mastra suspend and resume
author_or_publisher: Mastra
source_type: documentation
evidence_level: primary
independence_group: mastra
url_or_path: https://mastra.ai/docs/workflows/suspend-and-resume.md
published_or_updated: undated
accessed: 2026-12-09
credibility_score: 5
recency_score: 5
relevance_score: 4
---

# Mastra suspend and resume

## Key evidence
Native durable suspension and resume support waiting for authorization or external work. Resume must use trusted actor identity and reconcile previously started owner jobs, not start another generator run.

## Claim effects
Supports H4 and qualifies H3: supported native orchestration does not establish observed concurrency or a speedup.

## Limitations
Documentation and installed source are one independence family. Current website may be newer than installed core 1.86.0. Public web tool returned no content during research; researcher retrieved official Markdown directly and compared with installed declarations/runtime. No runtime replay was performed.

## Score rationale
Credibility 5: direct first-party specification, documentation, or reproducible source inspection. Recency is based on access and comparison to the installed or checked-out version, not an assumed publication date. Relevance follows the exact instruction, orchestration, target, or brand question; discovery-only sources are not substantive corroboration.

## Follow-up
Recheck the named public API and installed source after dependency or native-service upgrades; verify actual request-context and durable execution behavior in focused regression tests.
