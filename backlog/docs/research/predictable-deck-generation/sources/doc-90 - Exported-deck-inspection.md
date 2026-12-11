---
id: doc-90
title: Exported deck inspection
type: other
created_date: '2026-12-11T22:44:09Z'
updated_date: '2026-12-11T22:47:57Z'
---
---
source_id: deck-bundle
title: Supplied American Airlines Lakebase deck ZIP
author_or_publisher: User-provided local export
source_type: observation
evidence_level: primary
independence_group: supplied-run
url_or_path: /Users/reggie.pierce/Downloads/American Airlines Lakebase - From insight to action.zip
published_or_updated: 2026-12-09
accessed: 2026-12-09
credibility_score: 5
recency_score: 5
relevance_score: 5
---

# Exported deck inspection

## Score rationale
Direct examination of ZIP central directory, manifest and JSON documents without extraction or modification. Exact input SHA-256 in ignored local baseline. It supports structural claims, not visual acceptance.

## Key evidence
- `manifest.json` identifies deck `american-airlines-lakebase-pitch`, revision 0, packed at `2026-12-09T05:45:41.776Z`. `deck.json` has one 15-slide section ordered `aa-lb-01` through `aa-lb-15`, `theme: simple`, and 106 assets. ZIP contains 135 entries.
- Slide titles cover Lakebase architecture, application use case, access control, cost, six-week pilot, success criteria, and two source slides. Every slide has speaker notes. The deck is a concrete useful output despite the inefficient path.
- No generated brand package is a deck-level reference in `deck.json` and the 15 slide JSON documents have no `ext.presentation.brand` reference. This does not prove that no visual styling or official logo artwork is present: the slides have authored SVG and color literals. It does mean the brand-generation result is not traceably attached as a reusable package in the exported document.
- Deck JSON and the event trace alone do not prove rendered contrast, overflow, visual consistency, real-world rights to assets, or that the ZIP was validated after copying. No screenshot or PDF preview is part of this source.

## Claim effects
Supports H2 on brand-package reuse gap and a need for evidence-bearing output. Cannot decide visual quality beyond the user's own assessment.

## Limitations and incentives
The exported deck is a snapshot after the turn; no server provenance or render records are guaranteed. Reproducing the deck by executing untrusted slide content is outside this research scope. No customer deployment or endorsement is inferred.

## Follow-up
Recheck the named public API and installed source after dependency or native-service upgrades; verify actual request-context and durable execution behavior in focused regression tests.
