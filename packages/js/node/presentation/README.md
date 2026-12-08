# @dbx-tools/presentation

Node-only presentation storage and engine integration. `PresentationStore` currently supports scoped create, inspect, native mutation preview/apply/undo, and structural validation. It stores immutable document candidates in the host's `FileSystem` and coordinates accepted heads and request IDs in Postgres. Browser code imports `@dbx-tools/shared-presentation`, never this package or the native engine runtime.

```ts
import { createPresentationFiles } from "@dbx-tools/presentation";

const presentations = createPresentationFiles({
  deckDirectory: "/srv/presentations/company-brief",
  cwd: "/srv/app",
});
const saved = await presentations.list();
```

`createPresentationFiles(source)` reads a host-selected native saved-deck
collection and builds fresh HTML or PDF using the pinned dbx-slides release.
`find(id)` validates the saved reference and resolves collection containment
before rendering. Export output uses a temporary directory removed after the
file is read. Importing the package and creating the file adapter do not install
the engine. The first native operation lazily installs or reuses the release in
the shared versioned executable cache through `@dbx-tools/core` `bin.ensure()`.
Hosts may supply `source.executable` for a managed development checkout. The
adapter does not initialize a revision store, create a database pool, or copy a
saved deck into another persistence model. The AppKit presentation plugin
composes these native file capabilities with authentication and tools.

## Initialize durable storage

The host supplies a writable, rooted `FileSystem`, one shared Postgres pool and namespace, explicit durability and writer topology, adapter consistency, renderer capabilities, durable Mastra workflow readiness, and finite limits. Call `initializePresentationStore(runtime)` at startup; it verifies workflow readiness, a complete filesystem write/read/delete, and versioned SQL metadata provisioning before returning a store. A memory filesystem and volatile configuration are refused for durable startup. The host retains ownership of filesystem and pool lifecycle. All writer instances for a namespace must use the same metadata database and content store.

```ts
import { initializePresentationStore } from "@dbx-tools/presentation";

const store = await initializePresentationStore({
  durability: "durable",
  namespace: "application",
  files,
  pool,
  topology: "shared-multi-host",
  storageConsistency: "complete-read-after-write",
  workflowStorage,
  renderers: {
    native: true,
    html: true,
    pptx: true,
    pdf: { available: false, browser: "unavailable" },
  },
  limits,
});
```

The caller scope is supplied to store methods from host identity, never from a deck or tool input. Stored document bytes are checksum-verified on read. A duplicate accepted request returns its original outcome, including the native inverse; a changed payload under the same request ID fails. Undo retrieves that inverse by the source request ID and applies it only against the matching current revision. A stale base conflicts without publishing a revision. Interrupted candidates remain unreachable until their protection period expires, then reference-checked collection fences and removes them.

## Store authorized resources

`PresentationResourceStore` persists authorized asset, brand snapshot, layout pack, preview, thumbnail, and completed artifact bytes through the same configured `FileSystem`. Paths are derived from the configured namespace and caller scope; callers provide only opaque identifiers. Reads require the original digest and size and recheck both. The store accepts bytes or validated JSON, never host-local paths or remote URLs, and has no local-disk fallback.

Durable adapters must provide complete writes and read-after-write visibility. Generic rename, move, or `overwrite: false` behavior is not treated as a transaction. Memory mode is explicit and lost on restart. Local and supported remote adapters use the same contract; unsupported writable configurations fail startup. Postgres stores only scoped heads, immutable references and digests, request metadata, and operation/workflow associations. It does not store document, asset, or artifact bytes.

Published content is immutable and checksum-verified. The current implementation does not run automatic retention or collection: unreachable candidates remain until reference-checked recovery and garbage collection are implemented. A lost commit acknowledgment is recovered through the scoped request record; incomplete filesystem writes and integrity mismatches fail without changing the accepted head.

The browser and schema engine artifacts remain pinned under
`vendor/turboslide-engine`. Native CLI, export, resources, contracts, and skills
come from the independently released dbx-slides archive and are installed only
on first presentation use. See `scripts/presentation-engine/README.md` for the
source pin, licensing, and package boundaries. Durable and explicitly volatile
host modes remain distinct.

## Export capabilities

Hosts declare export support in `runtime.renderers` before registration. Native
bundles and self-contained HTML are always available from the packaged
document/runtime code. Editable PowerPoint and PDF use the pinned dbx-slides
release. PDF additionally requires an already managed browser supplied by the
host. The presentation package never downloads a browser, office suite, or
host-owned artwork.

An unavailable PDF browser or PowerPoint renderer disables only that format. Document editing, validation, native bundles, and HTML remain available. Brand resolution reports missing or export-ineligible fonts and requires an explicit substitute; exports must not claim embedded or matching typography when the selected font cannot be used.

Every export is pinned to an accepted revision and uses finite overall, stage, renderer, and observer deadlines from `PresentationLimits`. Cancellation reaches the native workflow and renderer. Status loss is an observer problem, not proof that the job failed; callers can reconnect using the durable operation id. A success response is valid only with a complete artifact manifest and checksum. Restarts reconcile native workflow state and retained artifact references rather than starting an untracked replacement.
