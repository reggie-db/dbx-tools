---
name: dbx-tools-slides
description: Author or revise editable native slide decks through dbx-slides with explicit target selection, saved-brand reuse, safe batching, revision ordering, source-backed content, and honest final verification. Use for presentation, deck, pitch, slide, template, or brand-applied authoring requests.
---

# dbx.tools slides

Use the native slides MCP tools and their current schemas. Do not invent tool fields, stage work in an unrelated default deck, or treat a created deck id as a changed MCP session target.

1. Load the exact tools needed together. When the discovered native schema offers `targetDeck`, pass the created deck's returned id as `targetDeck` on every subsequent tool call, including `deck_get_info`, slide writes and final checks. This targets one call, not the shared session. Confirm the returned deck id before writes. Do not stop at an empty created deck or ask the user to select it in the UI when native per-call targeting is available. If the schema lacks this capability, do not invent a field; use a supported targeted connection or report the limitation.
2. Discover compatible native templates/components before recreating geometry. Choose layouts by information relationship and keep text, rules, shapes, charts, and pictures editable.
3. Look up saved brands before starting generation. Generating or selecting a brand does not prove it was applied to the deck.
4. Edit existing slides in place: native writes are revisioned, so do not delete, trash, recreate, or restore a deck to revise its content. Batch only independent reads/research. Use one native `deck_update_slide` mutation batch per slide, then carry the returned revision into later writes. A successful revisioned write means continue from that state; do not replace it with trash/restore. Never run same-deck writes or restore and validation concurrently. After the last write completes, continue to final validation rather than treating the tool result as the end of the task.
5. Verify the actual delivered deck and revision. Report programmatic checks, visual review, and user approval separately.

Read only what the task needs:

- [Editorial recipes](references/editorial-recipes.md) for covers, arguments, ruled tables, architecture, scorecards, timelines, and closers.
- [Native authoring](references/native-authoring.md) for target, schema, template, source, and revision discipline.
- [Batching](references/batching.md) for validated concurrent reads and ordered writes.
- [Branding](references/branding.md) for lookup, generation lifecycle, and application evidence.
- [Quality](references/quality.md) for final-deck verification and evidence boundaries.
- [Provenance](references/provenance.md) for the neutral method and native owner references.
