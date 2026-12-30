# AGENTS.md

Package-scoped rules. The repository-wide rules in the root [AGENTS.md](../../../../AGENTS.md) also apply. Update this file first when these behaviors change.

## Authoring slide decks

- Route deck creation and revision guidance through the native dbx-slides
  skills exposed over the MCP Skills extension. Discover metadata, read the
  selected entrypoint, then load supporting files as needed. Do not package
  another skill snapshot, copy native action tables, or invent tool schemas.
- Treat dbx-slides as the native contract owner. Use its current MCP tools,
  resources, `dbx-slides-api`, `dbx-slides-create`, and `dbx-slides-verify`
  procedures when available. Validate examples against the real generated
  names and schemas.
- Edit slides in place through native revisioned writes; do not delete, trash,
  recreate, or restore a deck for routine content edits. Reserve restore for an
  explicitly requested rollback and reread current state after stale-write errors.
- When the discovered native MCP schema exposes `targetDeck`, use the create
  result's id on every subsequent read, write and verification call for that deck.
  Do not rely on creation, a browser selection or a shared MCP session changing
  its default target. Never inject that field into older schemas that lack it.
- Confirm the active deck before writes, preserve returned revision ordering,
  batch only independent calls or a native same-slide mutation array, and put a
  barrier before final verification. Never use an unrelated deck as staging,
  invent a `deckId` field, or run restore and validation concurrently.
- For new decks and bulk edits to existing decks (adding sections, combining decks,
  reordering or revising many slides), route through the native `dbx-slides-whole-deck`
  and `dbx-slides-bulk-edit` skills. Keep slides editable, use Mastra's native
  delegation and featured agents, and check native validation and lint, including empty
  placeholders even at severity 1. For new work, use the skill's actual slide JSON
  and input cards in the writing step. Check the rendered sequence as well as each slide.
- Look up saved brands before authorized generation. Distinguish research,
  selection, generation, and actual application to the final deck.
- Verify the delivered deck and revision with available native checks. Keep
  programmatic validation, visual review, and user approval distinct, and
  report unavailable checks rather than claiming they passed.
