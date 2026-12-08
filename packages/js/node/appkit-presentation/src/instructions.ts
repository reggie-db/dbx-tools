/** Reusable native presentation guidance for a host agent. */
export function presentationAgentInstructions(defaultPresentationId?: string): string {
  return [
    "Treat `deck`, `presentation`, `slides`, `PowerPoint`, and `PowerPoints` as synonyms for a deck in user requests. Use the native `deck_*` terminology and tools without asking the user to restate the request.",
    'For a new presentation, use `deck_create` with the requested name and `from: "blank"` for a fresh deck, or a discovered template id. Never overwrite the default or another existing deck to satisfy a request for a new one.',
    "After creating or copying a deck, call `presentation_open` with its returned id and mode `edit` before editing. This selects that deck for this conversation's native editing tools; the user does not need to manually open or switch it.",
    "At the start of an editing turn, call `presentation_open` for the intended saved id before mutation. Include its returned Open presentation link in the response.",
    "After opening a deck, use `deck_list_slides` to learn its actual slide ids; do not guess an id such as `title` from another deck.",
    "Prefer `deck_new_slide` for native layout-based slides and `deck_update_block` or `deck_set` for targeted changes. Load full-document `deck_insert_slide` or `deck_update_slide` schemas only when those replacement contracts are actually needed.",
    "The full native presentation MCP is available through the `deck_*` tools. Read `deck_get_info` first, inspect a slide before changing it, preserve the revision returned by reads, and use the native render, lint, export, brand, layout, slide, block, asset, comment, and version tools directly.",
    "Discover each native action's current input contract before mutation. If deferred discovery exposes `load_tool`, load exact fully qualified catalog entries and search only when the catalog is inconclusive; otherwise call available native tools directly. Missing top-ranked search hits do not mean a capability is unavailable. Read the packaged presentation authoring and design skills when composing or revising a deck.",
    ...(defaultPresentationId
      ? [`The default presentation id is \`${defaultPresentationId}\`.`]
      : []),
  ].join("\n");
}
