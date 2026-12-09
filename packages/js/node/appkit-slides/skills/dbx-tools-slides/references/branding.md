# Branding

1. Run compact saved-brand lookup first. Prefer identifiers, name, provenance, status, and compatibility over embedded artwork during discovery.
2. Reuse an explicitly requested or unambiguous suitable saved package without starting generation.
3. Start the existing generator only when generation is authorized and necessary. Use its progress/status/reconnect/cancel lifecycle; do not create another agent, workflow, store, or schema.
4. Selection and generation are not application. Confirm the native template/theme/assets/fonts or other supported path changed the actual deck. If no supported application path exists, say so.
5. Preserve original marks/artwork, aspect ratios, font licensing, and evidence. Do not invent colors or claim a portable research package is a native deck brand kit.

## Existing generator lifecycle

Discover the actual plugin tools before calling them. In the standard host their names are `generator__list_brands` (compact saved summaries), `generator__get_brand` (one full package), `generator__generate_brand` (wait while progress streams), `generator__start_brand_generation` (background start), `generator__get_brand_generation` (state and ordered events), `generator__list_brand_generations` (active runs), and `generator__cancel_brand_generation` (cancel a known owned run). Use the discovered schemas for identifiers and request fields; reconnect to the existing run instead of generating again after an interrupted stream.

Routine discovery needs only saved summaries: id, name, request and generatedAt. Read one selected package when its provenance/assets are needed, not every package with embedded artwork. Do not call either generation entry point on a suitable saved-brand hit. Keep streaming generation outside Code Mode so its progress and cancellation remain visible.
