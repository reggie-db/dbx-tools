---
id: doc-189
title: 2026-12-07-add-embedded-presentations - proposal
type: other
created_date: '2026-12-11T22:45:21Z'
updated_date: '2026-12-11T22:58:52Z'
---
> Imported supporting material for [TASK-15](../../../../tasks/task-15%20-%202026-12-07-add-embedded-presentations.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

The presentation experiments demonstrate branded, editable decks, but creating, reviewing, and exporting them still requires a separate Turboslide application and local scripts. dbx-tools should provide that workflow inside its existing Mastra and browser surfaces, using its own branding, identity, filesystems, and lifecycle rather than operating another product.

## Accepted implementation follow-up

The portable engine and operation APIs retain the boundaries below. Subsequent user requests also added an explicitly configured native-host mode: a reusable AppKit plugin connects Mastra's native MCPClient to the full Turboslide Streamable HTTP MCP, optionally starting the native Studio sidecar on a random loopback port. This mode preserves host authentication, applies no additional presentation-tool approval gate, and shuts down the owned process tree through `@dbx-tools/core`. Its native action catalog is distinct from the restricted portable operation catalog.

The demo now configures that plugin rather than implementing its own presentation service. Shared browser contracts and the lightweight saved-viewer entrypoint remain separate from server engines. Selected saved identifiers drive viewing and PDF export. Packaged authoring/design skills and saved-brand tools are available to the root chat; streaming tools remain directly callable and are excluded from Code Mode through producer metadata.

## What Changes

- Add a presentation capability: an agent creates a deck from a brief, an existing brand, and reusable layouts; the user edits the same native document in the browser; either can request an export.
- Reuse a pinned, distributable subset of Turboslide's document/reducer, rendering, canvas-editing, and export APIs as an internal engine dependency. Establish its supported library distribution first, using a narrowly maintained library fork if necessary; do not import the scratch checkout, copy its algorithms into competing implementations, or launch its Studio/CLI/server.
- Add a small embedded editor with filmstrip, native text/shapes/images/tables/charts/diagrams, alignment, undo/redo, notes, preview, and export. Retain useful presentation composition, not Turboslide's application shell.
- Define a typed, versioned `BrandContext.extensions.presentation` contract for semantic colors, surface/foreground pairings, typography roles, chart colors, identity artwork, and explicit exceptions. Keep reusable layout/component geometry separate. A minimal existing brand works without new required fields.
- Persist decks, brand snapshots, templates, assets, and export artifacts through the existing `FileSystem` abstraction. Preserve revision checks, retry safety, crash recovery, and multi-tab conflict handling without importing Turboslide's local stores or collaboration service.
- Use host-provided Postgres for durable revision heads, request deduplication, and publication coordination while keeping content in `FileSystem`. Remove room-stream admission and retirement from the integrated editor, use fresh editor-instance identities, and bound export execution and observation. Postgres alone does not fix cloned browser identities or unbounded polling.
- Expose one operation set to AppKit tools, native Mastra agents/workflows, an MCP App, and the browser editor. Use Mastra's existing `MCPServer.appResources` and the official MCP Apps SDK; extend the current dbx-tools host integration where it lacks metadata/resource/browser support.
- Export editable PowerPoint, PDF, self-contained HTML, and a portable native bundle, with progress, cancellation, fidelity findings, and authorized downloads. Rendering runs outside the browser UI/request loop and never installs CLI tools on demand.
- Exclude standalone servers, local deck-folder discovery/watchers, hosted accounts, sharing/public links, access-request screens, comments, presence, realtime rooms, publishing, and Turboslide's own AI/CLI/worker infrastructure. The host still authorizes every read and write; “no sharing” does not mean public access.

## Capabilities

### New Capabilities

- `presentation-authoring`: branded generation, reusable editable layouts/components, and human/agent editing of one native document.
- `presentation-branding`: portable brand extension, semantic rebinding, font/asset handling, and layout-quality checks.
- `presentation-storage`: host-filesystem persistence, caller isolation, safe revisions, recovery, and host-owned authorization without a sharing subsystem.
- `mastra-mcp-apps`: native MCP App registration, metadata propagation, sandboxed browser hosting, and non-UI fallback, exercised by the presentation editor.
- `presentation-export`: revision-pinned asynchronous exports, fidelity reports, and host-authorized artifacts.

### Modified Capabilities

None. Existing scoped-filesystem protections and request-scoped Mastra tool behavior remain requirements; this proposal consumes them rather than redefining them. Direct Genie answer placement is unrelated and remains unchanged.

## Impact

Proposed packages follow existing boundaries: `@dbx-tools/shared-presentation` for browser-safe contracts, `@dbx-tools/presentation` for runtime operations, `@dbx-tools/appkit-presentation` for AppKit/Mastra composition, and `@dbx-tools/ui-presentation` for the editor/viewer and bundled MCP guest. Extend `appkit-mastra` and `ui-mastra` only for reusable native MCP App integration; reuse `shared-core`, `shared-fs`, `fs`, `postgres`, existing brand generation, model routing, workflow storage, and AppKit identity.

Projen owns package/build/export generation. New engine/export dependencies require a reproducible pin, browser/server dependency separation, third-party notices, and font/artwork license review. Existing local decks and concurrent dbx-tools changes are not migrated, overwritten, or published by this planning change. This is an OpenSpec proposal only, not implementation.
