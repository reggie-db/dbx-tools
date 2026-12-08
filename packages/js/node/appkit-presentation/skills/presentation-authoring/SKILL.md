---
name: presentation-authoring
description: Create, revise, rebrand, validate, open, and export saved editable presentations through the presentation plugin and native Turboslide tools. Use for slide or deck work, not general application UI.
---

# Presentation authoring

## Read before writing

- Discover the available presentation tools and read their current input contracts. Use the connected presentation service, not a second CLI process or direct writes to the deck store.
- Identify the requested saved deck by its id, then read its current revision, outline, brand and the slides you will change. Titles are not unique identifiers. Preserve unrelated slides, stable ids, extension data, chart values, diagrams and notes.
- For a new deck, use native `deck_create` with the requested name and either `from: "blank"` or a discovered template id. Then call `presentation_open` with the returned id and mode `edit` to select the new deck for this conversation before editing. The user does not need to switch it manually; never overwrite the existing default deck.
- Discover available templates and inspect their slides before choosing a layout. Reuse an appropriate native template or component rather than recreating the design as HTML or a slide-sized screenshot. Template and component copies are editable snapshots, not live-linked assets.
- Separate content work, style-only changes and a brand swap. A brand swap preserves business copy, chart data and composition unless the user also requests content changes. Create a separate copy when asked; never silently replace the source.

## Use the native write protocol

- Use the smallest supported mutation. Prefer changing a field or text range over replacing a whole slide. Reuse the revision returned by each accepted write.
- Prefer native `deck_new_slide` with a layout and targeted `deck_update_block` edits over loading full-document insertion or replacement contracts. Discover exact names from the native catalog and load only the schemas needed for the next operation; search suggestions are not instructions to load every match.
- Supply `baseRevision` and an idempotency key when the discovered action requires them. After an ambiguous timeout, inspect the saved state or replay the same idempotent request; do not generate a second write blindly.
- Acquire the native slide lease before a series of edits when that capability is available, and release it when done. Never force past a human lease. On a stale-revision refusal, read the current document and rebase the intended change rather than overwriting it.
- The tool or service owns authorization, validation, revisions, leases and persistence. Do not edit JSON files, construct a parallel lock, or bypass a refusal through filesystem commands.
- Call a single tool directly. Do not wrap it in Code Mode. Keep streaming generation and repair tools direct so their progress and cancellation remain available. Use Code Mode only when a genuine multi-call transformation or computation needs it.

## Reuse the saved brand

- Read existing saved brands before generating another. Use the branding tools to obtain the complete package, generation status and supported schema; do not reconstruct a brand from its compact list entry.
- When generation is requested, call the streaming brand generator directly and use its progress events. A started workflow is not a completed saved brand. Read the completed result before applying it.
- Keep portable identity, typography, voice, artwork and links in the shared brand contract. Presentation-only surface and font-role policies belong in its supported presentation extension. Do not invent extra root fields.
- Apply semantic color and type roles consistently. Preserve original artwork, fit replacement identity assets into their existing frames without stretching, and do not recolor product icons to imitate the destination company. Use `presentation-design` for composition and brand decisions.

## Finish the edited revision

- Batch related edits, then validate the changed slides using native schema validation, lint and render evidence. Fix invalid fields, missing assets and overflow before declaring completion. Avoid rerunning a full-deck review after every individual setter.
- Inspect the relevant light and dark appearances when the deck supports both. Check the actual font metrics, bounds, collisions, contrast and image aspect ratios, not just whether a mutation succeeded. Respect an explicit instruction that the user will perform visual review.
- For delivery, export the requested saved deck and revision. Check the native export report and inspect the resulting file when available. Do not claim PDF or PowerPoint fidelity from a successful HTTP response alone. Distinguish a generated artifact from a visually reviewed or pixel-verified artifact.
- Open the exact saved id through the plugin's returned in-app link. Return that link and any requested export link, the accepted revision, and unresolved findings. Never substitute a default deck or stale fixture when the requested id is missing.
