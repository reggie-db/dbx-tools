---
id: doc-111
title: Generator and slides owner findings
type: other
created_date: '2026-12-11T22:44:24Z'
updated_date: '2026-12-11T22:48:01Z'
---
---
source_id: slides-generator-owner
title: Native generator and slides ownership at current source snapshots
author_or_publisher: dbx-tools and dbx-slides repositories
source_type: observation
evidence_level: primary
independence_group: local-owner-source
url_or_path: /Users/reggie.pierce/Projects/github-reggie-db/dbx-tools and /Users/reggie.pierce/Projects/github-reggie-db/dbx-slides
published_or_updated: 2026-12-09
accessed: 2026-12-09
credibility_score: 5
recency_score: 5
relevance_score: 5
---

# Generator and slides owner findings

## Score rationale
Direct source at dbx-tools `a9216a7a4ee6` and dbx-slides `2a1919503e57`; source checkouts had concurrent edits and were not built. This does not establish deployed release behavior.

## Key evidence
- `@dbx-tools/appkit-generator` owns saved-brand summaries, full brand packages, durable generation start/status/list/cancel, and generated-result provenance (`packages/js/node/appkit-generator/src/plugin.ts:124-280`; `packages/js/shared/generator/src/brand.ts:110-162`). Tools are `autoInheritable:false`, but the demo attaches the full toolkit to the root Support agent. Full results can embed artwork; `list_brands` is deliberately compact.
- The generator already has a persistent user-scoped brand-generation workflow (`packages/js/node/appkit-generator/src/workflow.ts:153-220`; `src/plugin.ts:610-690`). A new specialist must orchestrate this owner, not implement another generator, job store, progress model, or retry policy.
- Generator output is `BrandContextSchema` for dbx-tools consumers; dbx-slides owns a different revisioned per-deck `BrandKit` schema with deck asset IDs, constrained fonts and light/dark color roles (`../dbx-slides/packages/schema/src/brand.ts:92-172`; actions `brand.get`/`brand.set` at `actions.ts:4154-4201`). No automatic bridge was found. A full generated brand is research/context until an explicit native boundary imports assets, translates canonical fields, calls revisioned actions, and verifies the rendered deck.
- Native dbx-slides MCP binds one session to one trusted user and one deck during initialize from `?deck=<id>`; later requests with another deck are rejected (`../dbx-slides/apps/server/src/server.ts:400-475`). `deck_create` returns a new ID but does not change the current session. The supported transition is another connection initialized for the created deck, not a fabricated `deckId` argument to bound actions.
- Native MCP publishes concise initialize instructions to read deck/slide, carry revisions, render, lint and use the review prompt (`../dbx-slides/packages/mcp/src/server.ts:90-96,139-145`). Native `turboslide-api`, `turboslide-create`, and `turboslide-verify` skills own detailed procedures. `deck_update_slide` batches one slide under one revision; leases coordinate longer write sequences. Content planning can parallelize, but commits to a shared deck revision require coordination.
- Verification skill requires current-revision rendering in both themes, contact-sheet review, no severity-3 lint, and an export report (`../dbx-slides/skills/turboslide-verify/SKILL.md:8-17,32-40`). This was not demonstrated for the supplied final deck in the event stream.

## Claim effects
Supports H2 and H4. Supports H1 only as a delivery/invocation problem because guidance already exists. Supports H3's read/plan versus revisioned-commit split.

## Limitations and incentives
No independent published documentation for this private/fork source; deployed sidecar release identity was not checked. Generated package to native BrandKit translation semantics are an unresolved design boundary. Existing saved brands may be stale, ambiguous or lack adequate provenance, so exact name matching alone must not silently choose one.

## Follow-up
Test published plugin registration, initialize instructions, new-deck connection rebinding, generator-result compaction, canonical schema translation if implemented, and current-revision artifact verification. Keep raw MCP passthrough distinct from Mastra tool hydration.
