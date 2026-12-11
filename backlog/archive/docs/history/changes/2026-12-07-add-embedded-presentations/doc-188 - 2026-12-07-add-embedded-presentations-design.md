---
id: doc-188
title: 2026-12-07-add-embedded-presentations - design
type: other
created_date: '2026-12-11T22:45:20Z'
updated_date: '2026-12-11T22:58:52Z'
---
> Imported supporting material for [TASK-15](../../../../tasks/task-15%20-%202026-12-07-add-embedded-presentations.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See `proposal.md` for motivation and the five capability deltas for acceptance behavior. This design is based on the local dbx-tools source and installed dependencies inspected on December 7, 2026.

### Accepted native-host mode

The original portable-library design remains available through the shared contracts, runtime, operations, workflows, and MCP App APIs. Later user requests additionally selected a full native Turboslide host for the demo. `@dbx-tools/appkit-presentation` owns that optional composition with Mastra's native `MCPClient`, native MCP proxy registration, and the upstream Streamable HTTP endpoint; it does not implement an MCP protocol or transport.

For a configured checkout, the plugin starts the native Studio server on a random available loopback port. `@dbx-tools/core.spawn` owns process-tree shutdown on startup failure and AppKit teardown. An explicitly configured external streaming MCP endpoint remains externally managed. Presentation tools preserve host caller authentication without an added approval gate. The full native catalog is discovered, not copied into a second action registry.

Browser configuration and saved-file routes are shared contracts; the lightweight `@dbx-tools/ui-presentation/saved` entrypoint hosts the native viewer in an isolated frame without importing the editor engine. Native catalog/viewer/export work stays server-side. The plugin packages presentation authoring/design skills, while generic streaming capability metadata excludes progress-enabled tools from Code Mode without synchronized name lists.

The scratch Turboslide checkout is at `61a3e1e6a647ea64f769be2d3fee4210da52fed6` and contains local edits. Its MIT-licensed engine packages are private, version `0.0.0`; they are not an established published library dependency. The prototype's local template, font, and brand modifications are not assumed to be upstream functionality or redistributable assets.

### Existing owners and integration gaps

Paths in this table are relative to dbx-tools unless prefixed with `Turboslide/`.

| Concern | Observed owner or source | Consequence |
| --- | --- | --- |
| Portable branding | `packages/js/shared/core/src/brand-utils.ts`; `packages/js/node/core/src/brand-files.ts` | Reuse `BrandContextSchema`, font/color contracts, asset resolution, and the extension namespace. Remote brand bytes must come through the authorized filesystem rather than local discovery. |
| Generated brands | `packages/js/node/appkit-generator/src/` | Consume the existing result's `.brand`; do not repeat brand research or invent another package format. |
| Files | `packages/js/shared/fs/src/fs.ts`; `packages/js/node/appkit-mastra/src/filesystems.ts` | Reuse `FileSystem` and its existing Mastra adapter. The interface does not promise transactions, atomic moves, or compare-and-swap. |
| Coordination | `packages/js/node/postgres/src/advisory-lock.ts`; `packages/js/node/core/src/process-lock.ts` | Postgres owns cross-process locking. Process locks do not coordinate replicas. |
| Tool dispatch | `packages/js/node/appkit/src/tool-operations.ts` | Use `defineOperations` and `toolRegistryFromOperations` for one operation catalog. |
| Mastra integration | `packages/js/node/appkit-mastra/src/agents.ts`, `mcp.ts`, `plugin.ts`, `server.ts` | Preserve request context, progress, approvals, and read-only defaults. Add native UI metadata propagation, registered MCP servers, and narrowly scoped routes where absent. |
| Browser conversation | `packages/js/ui/mastra/src/` | Add a reusable MCP Apps host and transcript result handling; current chart/data embeds are not an MCP Apps host. |
| Presentation engine | `Turboslide/packages/schema/src/{deck,mutations,reduce,validate}.ts` | Reuse native schemas, `mutationSchema`, `applyWrite`, inverse generation, and `validateDeck`. |
| Canvas/rendering | `Turboslide/packages/viewer/`; `Turboslide/packages/render/src/slide.ts` | Use editor/render primitives with explicit asset/font resolution. Avoid the identity/sharing-coupled chrome and Studio controller. |
| Export | `Turboslide/packages/export/src/pptx/build.ts`, `scene/extract.ts`, `pdf/build.ts` | Reuse native-element PPTX construction and the injected-browser seam. Replace filesystem-heavy orchestration with host scratch materialization. |

Installed Mastra versions inspected are `@mastra/core` 1.86.0 and `@mastra/mcp` 2.11.0. The installed MCP implementation supports `MCPServer.appResources` and `appsRequireClientSupport`; `@modelcontextprotocol/ext-apps` 2.0.3 supplies guest `App` and host `AppBridge`/`PostMessageTransport`. Declare direct dependencies where used rather than relying on transitive installation. Recheck these public APIs at implementation time if the workspace versions change.

## Goals / Non-Goals

**Goals:**

- Make one editable document accessible through native host tools, agent workflows, browser editing, MCP Apps, and exports.
- Keep each concern with its current owner: upstream presentation algorithms, dbx-tools branding and filesystems, Postgres coordination, Mastra execution, AppKit authorization, and the official MCP Apps transport.
- Support multiple browser tabs and application instances through revision conflicts and transactional publication, without realtime collaboration infrastructure.
- Preserve useful composition from the experiments as reusable layout packs rather than company-specific slide code.

**Non-Goals:**

- Running or embedding Turboslide Studio, its CLI, server, accounts, store leases/watchers, realtime rooms, sharing, comments, publishing, or AI infrastructure.
- Concurrent cursor presence, automatic operation merging, or CRDT collaboration. Conflicts require a fresh read and an explicit reconciled edit.
- General PPTX/ODP editing/import fidelity. Version one imports its own portable native bundles; reference decks inform approved layouts/assets, not an undocumented universal importer.
- Executable slide HTML, shaders, arbitrary code, dither pipelines, or automatic installation of browsers, office tools, or fonts.

## Decisions

### 1. Consume a library-only engine with one upstream owner

Use a reproducibly packaged, pinned subset of the engine's native schema/reducer, render/viewer, and export modules. Prefer a supported upstream distribution. Because the current packages are private, the initial delivery must establish a distributable artifact before feature implementation depends on it.

If upstream cannot provide the required distribution or public asset/browser seams, maintain a narrow library fork pinned to the inspected source. The fork remains the sole presentation-engine owner: retain upstream algorithms and MIT notices, expose the required library entrypoints, separate browser/server dependency graphs, and keep any necessary engine fixes tested there. Record the source commit, patch list, license inventory, and update procedure. Do not run the fork as another application or copy its algorithms into dbx-tools helpers. Repository ownership policy still applies; packaging an existing owner is not permission to duplicate it.

Exclude Studio, `packages/chrome`, the whole `DeckStore` contract, and their dependencies from the runtime graph. Do not implement dummy room, watch, lease, identity, or sharing methods to satisfy those larger interfaces. A missing public seam is an upstream/fork library change, not a local shadow implementation. A packed-consumer test must prove the feature works without the scratch source tree.

**Alternatives:** A separate Turboslide service retains unwanted identity, storage, and connection policies. A rewrite duplicates layout/reducer/export algorithms. Importing local source paths cannot produce a reliable published package. All are rejected.

### 2. Follow existing package and contract boundaries

| Proposed package | Responsibility | Boundary |
| --- | --- | --- |
| `@dbx-tools/shared-presentation` | Versioned wire/persisted envelopes, operation schemas, typed brand extension, layout definitions, findings | Browser-safe; compose the engine's native document/mutation schemas instead of mirroring them. |
| `@dbx-tools/presentation` | Revision publication, asset resolution, validation, engine/export invocation | Runtime-only; receives host filesystem and transactional metadata configuration. |
| `@dbx-tools/appkit-presentation` | AppKit plugin, operations, Mastra generation/export workflows, authorized routes | Composes existing auth, tool registry, model context, and workflow lifecycle. |
| `@dbx-tools/ui-presentation` | Editor/viewer, native components, bundled MCP guest | No Node, credentials, local filesystem, engine server, or application shell imports. |

`appkit-mastra` and `ui-mastra` own reusable MCP App registration/hosting extensions. Presentation-specific behavior stays in presentation packages. Projen owns package manifests, exports, dependencies, and generated build configuration. Persisted/wire contracts use described Zod schemas with inferred types; host handles use ordinary in-process types derived from their owners.

### 3. Extend the current brand contract without coupling identity to layout

Define an optional, versioned schema for `BrandContext.extensions.presentation`. Validate it at the presentation boundary without changing how unrelated consumers preserve other extension namespaces. Reuse existing colors, identity artwork, typography, and embedded/remote web-font descriptors. The extension supplies only presentation-specific policy:

- Semantic color bindings, including permitted accent panels, neutral surfaces, foreground/rule pairings, chart sequence, and meaningful diagram roles.
- Display/body/code role bindings to existing font descriptors, role sizes/weights/leading, explicit substitution choices, and export eligibility.
- Logo variant selection, clear-space/frame constraints, and narrowly named exceptions that still satisfy contrast checks.

The resolved deck stores the source brand snapshot, selected extension version, layout-pack version, explicit substitutions, and semantic bindings separately from resolved colors and metrics. Applying a brand resolves bindings from the authored base state; it does not search-and-replace hex values or repeatedly scale typography. A-to-B-to-A and A-to-A tests must preserve content, object IDs, base geometry, and identity intent.

A brand without the extension receives deterministic defaults derived only from its declared tokens and available fonts. White text on permitted dark/accent surfaces is a pairing policy, not an invented company shade. Preserve intentional bold Lava panels where the supplied Databricks brand allows them. Do not infer approval for undocumented tints, replace AmericanSans silently, or recolor authentic logos. Missing assets or pairings produce actionable findings.

Layout packs own canvas sizes, grids, spacing, typography scale constraints, component slots, alignment anchors, and reserved logo/footer frames. Packs expose the same native definitions to agents and editor insertion. The initial approved pack should capture the experiments' editorial title/accent panels, metric grids, architecture/flow diagrams, comparison layouts, timelines, and closing slides. Reference-company artwork is never bundled into a generic pack without redistribution permission. Host UI controls remain on the host theme.

**Alternative:** A second complete brand schema or hard-coded company themes would drift from current generator output and make swaps lossy. Global recoloring would also alter business diagrams and product marks.

### 4. Keep content in FileSystem and publication metadata in Postgres

Durable mode requires a host-provided Postgres connection and existing Mastra durable workflow storage. The host may use its existing Lakebase/Postgres integration; the presentation feature does not provision a database or start a storage service. Documents, brand snapshots, packs, assets, previews, and export bytes remain in the authorized `FileSystem`. Postgres holds scoped document heads, immutable revision references/checksums, request hashes/outcomes, and operation-to-workflow references. These are coordination metadata, not a second document store.

All keys include the host's authorization scope and configured storage namespace. Resolve filesystem roots from caller context; never accept a raw root, principal, or arbitrary path as authority from a tool. Authorize document, asset, status, MCP resource, and download access independently. Use the existing Mastra filesystem adapter when a workflow requires a workspace.

Mutation publication follows this protocol:

1. Authorize and validate the requested base revision, schema, assets, and limits. Compute a canonical request hash scoped to the operation and caller/resource namespace.
2. Build a complete candidate using the native reducer outside the short publication transaction. Write candidate content to a unique immutable filesystem location; read back and verify its manifest, referenced assets, sizes, and checksums. Never reuse a candidate path for different bytes.
3. Use `withAdvisoryTransactionLock` on the document's scoped key. Inside that same transaction, check the idempotency record before the head: an identical accepted retry returns its stored result even if its original base is now stale. A reused identifier with another payload fails.
4. Recheck the current head against the requested base, then atomically insert the accepted revision reference, advance the head, and save the idempotency outcome. Uniqueness constraints provide another defense. Conflict returns the new revision without accepting the candidate.
5. Acknowledge only after commit. Reads follow the committed head, never a filesystem directory listing or a partially written candidate. A process failure after commit is handled by the stored idempotency outcome.

Filesystem writes and database commits are not one distributed transaction. Write complete bytes first; publish their reference second. Failed or conflicting candidates remain unreachable and are collected only after a grace period and a reference recheck under the publication lock. Export pins and in-flight candidates must prevent premature collection. Protect published bytes from mutation through presentation operations; unsupported external root writes invalidate integrity and produce an error. Supported adapters must demonstrate complete-write/read-after-write behavior; generic `move` or `overwrite:false` alone does not establish that guarantee.

Both single-host and multi-host durable deployments use this protocol. Configuration must identify writer topology and shared database/storage namespace; independent metadata databases targeting one writable namespace are unsupported. Process locks may reduce local contention but never establish cross-instance correctness. Explicit volatile mode uses memory metadata and memory content for tests/demos only, advertises lost-on-restart behavior, and is never an implicit production fallback.

**Alternatives:** Filesystem-only check-then-write or rename cannot guarantee safety across supported adapters. A second SQL-backed filesystem would duplicate the abstraction and mix content with coordination. A durable single-writer journal would add another persistence protocol and is deferred.

### 5. Define operations once and let Mastra own workflow execution

Use AppKit's operation registry to define create, inspect, layout/component discovery, targeted mutation preview/apply, brand preview/apply, validate, open/present, export start/status/cancel, and artifact resolution. Use the same parsed operations for native tools, MCP tools, editor requests, and workflow steps. Share metadata, cancellation, progress, approval policy, error taxonomy, and request-scoped identity; do not create a presentation action dispatcher beside AppKit.

Generation uses the host's configured model/agent context: resolve authorized brand and layout pack, outline and populate native component slots, validate engine structure and layout/brand quality, then publish one accepted revision. Candidate edits to an existing deck retain its base revision and fail with a conflict if a human saved meanwhile. No provider credentials or model routing are copied from Turboslide. Generation requests receive a persisted operation/run reference and idempotent start behavior.

Register workflows through existing Mastra integration. Use native persisted workflow state and execution APIs for progress, cancellation, restart reconciliation, and retries; do not build a custom worker queue, lease scheduler, or timer-based daemon. Persist the operation/run association before executing side effects. Reconcile a recorded but not-started run idempotently on retry/restart, so a crash between registration and start cannot lose accepted work or launch duplicate publication. Do not assume workflow persistence alone guarantees exactly-once side effects: revision and artifact publication retain their own transactional guards.

### 6. Register a native MCP App inside the existing host

Mastra's built-in MCP `apps` configuration covers built-in components rather than arbitrary editor resources. Register a native `MCPServer` with `appResources` and presentation tools through the existing Mastra instance's `mcpServers` support. Extend dbx-tools composition to pass these registrations through, and narrowly permit their native routes in the current server allowlist. Do not open unrelated admin routes, create a separate port/process, or make an agent call its own HTTP MCP endpoint.

Advertise the editor via native `mcp._meta.ui.resourceUri` metadata. Preserve this metadata through AppKit-to-Mastra adaptation and structured transcript persistence. Bundle the guest as an inline resource at build time so published packages require no checkout or runtime HTML path discovery. Apply protocol capability negotiation while preserving non-UI create/edit/export tools for clients that cannot display Apps.

Use the official SDK's guest `App` and host `AppBridge`/`PostMessageTransport` rather than handwritten JSON-RPC or message handling. Host integration supplies an isolated sandbox, protocol-compatible CSP, source validation, explicit resource/action allowlists, size bounds, and teardown. Credentials remain host-side. Local host access uses an in-process protocol adapter to the same native tool/resource registrations rather than a second operation catalog or self-HTTP loop.

Existing read-only MCP defaults remain unchanged. Explicit host configuration permits presentation mutations only for the selected app/action set, after caller authorization; it must not enable global `allowWrites` or expose unrelated approval-gated tools. The presentation resource cannot call arbitrary host tools. Historical results contain stable presentation/resource references, not trusted document snapshots or permanent bearer URLs; reopening reauthorizes and fetches current state.

**Alternative:** A bespoke chat prose marker duplicates the standard protocol and fails external clients. Reusing the whole upstream MCP server imports excluded storage/account behavior. Both are rejected.

### 7. Build a slim editor without room or session-storage identity coupling

Compose the native viewer/editor primitives inside dbx-tools controls. Keep filmstrip, native element editing, selection, alignment/distribution, notes, undo/redo, preview, and export. Do not import the Studio controller or identity-coupled chrome. Expose an inline preview and a host-owned larger editor surface for narrow chats, with keyboard access and focus restoration.

Each live editor mount creates a fresh in-memory random instance ID. Copied session storage cannot determine that ID. Reconnection within the same mounted editor may reuse its own identity; a new mount/reload is a new instance. Request idempotency IDs identify individual payloads and are distinct from editor identity. Keep pending edits and undo history scoped to presentation, instance, and base revision. Do not replay another instance's autosave queue from shared browser storage. Never use client identity as authorization.

Use ordinary authorized requests for document reads and revision-checked saves. Refresh the head on focus/reopen and after conflicts. A stale save preserves the local edit for reconciliation rather than overwriting current content. Undo inverses are valid only against their matching accepted revision; do not automatically rebase another caller's changes. Version one requires no persistent notification stream. Any later host notification support must be optional, bounded, and teardown-safe, with request-based fallback.

### 8. Export pinned revisions with finite execution and observer lifetimes

An export references a committed immutable revision and its resolved fonts/assets/options. Start returns promptly with a durable operation reference. Mastra runs validation, rendering, format construction, artifact persistence, and reporting outside the editor main thread and normal request handler, with host-controlled bounded worker/browser capacity. Renderer-heavy work must not block the host event loop.

Reuse native PPTX construction with editable text/shapes/tables/charts/diagrams for the supported subset; do not accept upstream full-slide flattening as the default. Report every rasterized or unsupported element. Produce PDF with a host-configured managed browser, offline HTML with permitted assets included, and a native bundle with the document, bindings, pack/brand snapshots, asset manifest, and bytes. Browser-based scene extraction receives an injected browser. Filesystem-only export internals receive transient materialization under the existing `localFS.scratchFS`; final artifacts always return to authorized `FileSystem` storage.

Configure finite overall workflow, per-stage, per-renderer, and per-status-request deadlines. Deadline/cancel signals reach the native workflow, render page, worker, and scratch cleanup. A non-cooperative render worker must be terminated using existing host lifecycle facilities. Fence artifact publication by operation identity, current attempt, deadline, and cancellation outcome under transactional coordination; a late renderer cannot turn a timed-out/cancelled run into success. Use workflow state as the execution owner, with the publication guard preventing stale attempts from exposing output.

The observer has its own bounded requests/retries. Losing status access changes the UI to an explicit reconnectable unknown state and stops its active spinner; it does not declare server failure or start another export. A success response without its report and complete artifact reference is a protocol error. On restart, reconcile native workflow state and publication references: retain completed artifacts, safely resume supported stages, or mark interrupted render work retryable-terminal. A committed artifact whose completion acknowledgment was lost is recovered rather than rebuilt blindly.

No runtime browser/CLI/office installation is allowed. Missing format capabilities appear in discovery and produce actionable errors. Font availability and embedding licenses are checked before rendering. Native/HTML formats remain usable when their own prerequisites are met. Downloads reauthorize durable artifact references and do not expose local paths or public links.

### 9. Address the reported multi-tab/export mechanisms explicitly

Source inspection confirms credible failure mechanisms; it does not establish the cause of the user's exact freeze. The earlier reported deterministic probe and 19-test result were not rerun for this proposal. No scratch engine fix is included in these planning artifacts.

| Reported symptom and source | Integration decision | Postgres or fork contribution | Acceptance regression |
| --- | --- | --- | --- |
| Shared stream cap: `Turboslide/packages/realtime/src/admission.ts:39` caps anonymous identities at 4 streams and signed-in identities at 8 across tabs/decks. | Exclude room/presence streams; request-based reads, saves, and status remain available across tabs. Do not simply raise the cap. | Moving storage to Postgres cannot change admission policy. If an engine fork includes the stream modules for other consumers, those remain outside this integration. | Open more than 8 editor instances; verify reads/saves/exports require no room connection and optional notification failure cannot block them. |
| Copied tab identity: `apps/studio/src/editor/client-ids.ts:69` restores a session-storage tab token; `apps/studio/src/server/room.ts:3194` releases slots for the same identity/token before admission. Previous-client retirement also accepts IDs within the same principal/deck. | Fresh in-memory instance IDs; no shared retire-list lifecycle; request IDs are separate. | Postgres cannot distinguish cloned browser IDs without changed client lifecycle. If retained upstream stream code needs this behavior, fix and test it in the engine owner, not a dbx-tools clone. | Start instances from identical copied storage; reconnect/dispose either; verify no cross-instance retirement, selection, save, or undo effects. |
| Endless export: `apps/studio/src/editor/controller.tsx:3655` polls in `for (;;)` and handles done only with a report. | Replace Studio polling with bounded native-workflow execution and observation, classified terminal errors, cancellation, and late-publication fencing. | Durable Postgres/workflow records support restart/status recovery; explicit deadlines and protocol validation fix indefinite waits. No fork of the old controller is needed. | Controlled stalled renderer, hung status request, malformed success, cancellation race, and restart yield explicit outcomes with editing responsive. |

The recommended fixes remove these mechanisms from the integrated product. Repairing the standalone scratch application's Studio behavior is separate work and is not implied by completing this proposal.

## Risks / Trade-offs

- **Private engine packages and dependency coupling** → Gate implementation on a packed library artifact with explicit exports, license inventory, browser boundaries, and an upstream/fork patch policy.
- **Postgres is required for durable authoring** → Reuse host provisioning and connections; fail configuration early. Keep explicitly volatile test/demo mode separate rather than advertising unsafe filesystem-only durability.
- **No cross-store transaction** → Persist immutable verified bytes before transactional publication; protect references, reconcile crashes, and collect only unreachable candidates. Treat external content mutation or unsupported remote consistency as integrity failures.
- **Workflow storage is not itself a distributed executor** → Use its actual native execution/recovery semantics, persist run registration, make side effects idempotent, and fence publication. Do not claim exactly-once rendering.
- **Editable PPTX can diverge from browser rendering** → Define the supported native subset, share font metrics/resolution, report fidelity limits, and test representative exports; never conceal differences by rasterizing the whole deck.
- **Proprietary brand fonts/artwork may be unavailable or non-redistributable** → Keep host-owned licensed asset references, require explicit substitutes, and never distribute account/company assets as generic defaults.
- **Removing collaboration changes conflict UX** → Preserve unsaved work, show current revisions and affected slides, and require explicit reconciliation. Multiple tabs remain supported without live cursor presence.
- **Embedded editor resources are executable application code** → Bundle trusted guest code, reject executable slide content, enforce protocol isolation and least privilege, and test unauthorized bridge/resource actions.

## Migration Plan

1. Deliver the reproducible engine library and isolated browser/server exports. No dependency on the developer scratch checkout may enter published packages.
2. Add generated package/configuration surfaces, brand extension, layout definitions, and metadata migrations behind an opt-in presentation plugin. Existing `BrandContext` inputs remain valid and unrelated extension namespaces stay intact.
3. Enable durable mode only with an authorized filesystem namespace, host Postgres, and durable Mastra workflows. Run additive, versioned metadata migrations using existing Postgres migration/locking ownership. No automatic scan of local decks or takeover of an existing filesystem root.
4. Deliver operation workflows, embedded editor, native MCP App hosting, and export as one opt-in host composition. Preserve current read-only tool defaults and request-scoped authorization.
5. Add a synthetic demo using two licensed/fixture brands, round-trip swapping, browser and agent follow-up edits, multiple tabs, export, and restart/conflict examples. Manually chosen native prototype imports must copy authorized bytes into the host namespace, validate schema/version, and retain the originals unchanged.
6. Validate deterministic unit/integration regressions, packed consumers, native MCP discovery/resource reads, browser editing/bridge behavior, and export fidelity before enabling in consuming applications. No production deployment or publication is authorized by this proposal.

Rollback disables presentation/MCP App registration and new workflow starts while retaining existing content, metadata, and artifacts for re-enablement or authorized export. Avoid destructive down-migrations. Drain or cancel active workflows through native lifecycle controls; do not delete files or rewrite decks during rollback. An incompatible future schema version must fail explicitly rather than opening and resaving a degraded document.
