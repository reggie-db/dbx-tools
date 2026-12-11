---
id: TASK-15
title: 2026-12-07-add-embedded-presentations
status: Done
assignee: []
created_date: '2026-12-11T22:46:32Z'
updated_date: '2026-12-11T22:55:27Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-embedded-presentations/doc-187
    -
    Migration-source-metadata-openspec-changes-archive-2026-12-07-add-embedded-presentations.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-embedded-presentations/doc-188
    - 2026-12-07-add-embedded-presentations-design.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-embedded-presentations/doc-189
    - 2026-12-07-add-embedded-presentations-proposal.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-embedded-presentations/specs/mastra-mcp-apps/doc-190
    - 2026-12-07-add-embedded-presentations-specs-mastra-mcp-apps-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-embedded-presentations/specs/presentation-authoring/doc-191
    - 2026-12-07-add-embedded-presentations-specs-presentation-authoring-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-embedded-presentations/specs/presentation-branding/doc-192
    - 2026-12-07-add-embedded-presentations-specs-presentation-branding-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-embedded-presentations/specs/presentation-export/doc-193
    - 2026-12-07-add-embedded-presentations-specs-presentation-export-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-embedded-presentations/specs/presentation-storage/doc-194
    - 2026-12-07-add-embedded-presentations-specs-presentation-storage-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-add-embedded-presentations/doc-195
    - 2026-12-07-add-embedded-presentations-tasks.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source change was already archived. Done preserves that recorded disposition, including any documented deferred or waived acceptance.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 1.1 Establish a reproducible library-only artifact from the pinned engine source, preferring supported upstream exports and using the narrow fork described in the design when necessary; verify a clean packed consumer imports schemas, reducer, viewer/render, and export entrypoints without the scratch checkout.
- [x] #2 1.2 Expose missing public asset/font/browser injection seams in the engine owner and retain its native algorithms; verify focused engine tests and document the source pin, patch inventory, update procedure, MIT notices, and independent font/artwork licenses.
- [x] #3 1.3 Separate browser and server exports and exclude Studio, chrome, local stores, rooms, accounts, and CLI dependencies; verify browser bundle/import-boundary tests reject Node runtime and excluded application modules.
- [x] #4 2.1 Define the four presentation packages and direct external dependencies through the owning Projen configuration, then synthesize generated exports/build configuration; verify synthesis freshness, package graph, workspace dependency policy, and affected package builds.
- [x] #5 2.2 Define described Zod schemas for presentation references, revision envelopes, operation inputs/results, findings, and artifact manifests by composing the engine's native document/mutation schemas; verify real boundary parsing, defaults, refinements, unknown-key handling, and browser-safe imports.
- [x] #6 2.3 Define typed host configuration for authorized filesystems, durable Postgres/workflow integration, writer topology, renderer capabilities, limits, and finite deadlines; verify missing durable prerequisites fail startup and explicitly volatile mode cannot claim durability.
- [x] #7 2.4 Document package responsibilities, supported native elements, excluded application features, and minimal host composition in package READMEs; verify examples use generated public exports and no Turboslide process, local checkout, or CLI installation.
- [x] #8 3.1 Add the versioned optional presentation extension at the existing `BrandContext.extensions` boundary, reusing current color/font/asset contracts; verify old brands and generator `.brand` inputs remain valid, unrelated namespaces survive, and invalid versions/token references fail precisely.
- [x] #9 3.2 Implement semantic brand resolution from authored bindings and base typography, including explicit surface/foreground pairings, chart roles, font substitutions, and asset variants; verify A-to-A and A-to-B-to-A stability, intentional accent panels, dark-surface contrast, unchanged business content, and authentic logo bytes/aspect ratios.
- [x] #10 3.3 Add versioned native layout/component definitions for editorial titles, accent panels, metric grids, architecture/flows, comparisons, timelines, and closing slides using approved reference compositions; verify agents and editor discover the same definitions and insertion into a second brand retains geometry without source-company identity.
- [x] #11 3.4 Implement quality findings for token resolution, font availability/eligibility, text fit, bounds, declared alignment, unintended overlaps, and logo/footer frames; verify fixtures cover uneven metric cards, long text, missing AmericanSans, explicit substitute reflow, and a logo crossing its footer rule.
- [x] #12 3.5 Document extension authoring, layout slots/constraints, substitution policy, and asset licensing in presentation package guides; verify two fixture brands use the documented schema and slide branding never restyles host controls.
- [x] #13 4.1 Implement authorized content, asset, pack, brand snapshot, and artifact access using existing `FileSystem` and the existing Mastra filesystem adapter; verify equivalent operations on memory, local, and a supported remote adapter without unconfigured disk fallback or local deck discovery.
- [x] #14 4.2 Add versioned Postgres metadata migrations for scoped heads/revision references, request hashes/outcomes, and operation/run associations using existing Postgres ownership; verify migration idempotence, shared namespace constraints, and no document/asset bytes stored as a parallel SQL filesystem.
- [x] #15 4.3 Implement immutable candidate write/verification followed by short transactional head/idempotency publication using native advisory transaction locks and uniqueness constraints; verify concurrent independent connections cannot both accept the same base, accepted retries return the original result, and changed-payload retries fail.
- [x] #16 4.4 Implement interrupted-publication recovery and unreachable-candidate collection with reference checks and active export/candidate protection; verify injected failures before byte completion, before commit, and after commit preserve the correct head and recover lost acknowledgments without duplicate revisions.
- [x] #17 4.5 Enforce host scope on document, asset, thumbnail, preview, operation-status, and artifact requests; verify cross-caller identifier guessing, traversal, symlink escape, unauthorized remote/host-local asset references, and direct invocation of excluded sharing/presence actions are denied.
- [x] #18 4.6 Document supported adapter consistency, namespace/topology configuration, integrity failures, retention, recovery, and explicit volatile-mode limits; verify an adapter contract suite and startup tests reject unsupported writable configurations instead of claiming generic atomic moves.
- [x] #19 5.1 Define presentation create/inspect, component discovery, mutation preview/apply, brand preview/apply, validation, open/present, and artifact operations with AppKit's existing operation registry; verify direct AppKit and native Mastra calls use the same validators, authorization, progress, cancellation, and approval metadata.
- [x] #20 5.2 Implement targeted native edits and revision-safe inverse undo using the engine reducer; verify dry runs do not persist, affected-object summaries are accurate, unrelated slides survive, and stale apply/undo returns a conflict without changing accepted content.
- [x] #21 5.3 Register a native Mastra generation workflow using host model context, selected brand, and layout pack, publishing only validated candidates; verify scripted model fixtures cover successful editable output, missing inputs/model, unsafe content, limits, cancellation, and a human edit racing generation.
- [x] #22 5.4 Persist idempotent operation/run association before side effects and reconcile interrupted native workflow starts/results; verify controlled crash/retry cases neither lose accepted work nor publish twice and do not introduce another workflow queue or scheduler.
- [x] #23 5.5 Document runnable generate, inspect, targeted edit, brand swap, and cancellation examples through published tools; verify examples against the native registry and preserve current request-scoped tool behavior.
- [x] #24 6.1 Extend existing Mastra composition to register native `MCPServer` instances with bundled `appResources`, and allow only their required native routes; verify published plugin registration, MCP initialize/discovery/resource reads, and continued denial of unrelated admin routes.
- [x] #25 6.2 Preserve standard UI metadata through AppKit tool adaptation, native direct-agent results, and serialized conversation history; verify a completed live and historical tool result reopens the current authorized deck without replaying a snapshot write or using self-HTTP.
- [x] #26 6.3 Implement the reusable `ui-mastra` MCP App host with the official SDK bridge/transport and protocol-compatible sandbox, CSP, action/resource allowlists, sizing, and teardown; verify source spoofing, credential/parent access, unapproved tools, stale frames, and resource-load failure are denied or safely surfaced.
- [x] #27 6.4 Bundle the presentation guest using the official guest API and route allowed actions to the existing operations; verify a packed consumer serves the guest without runtime source files and an external capable MCP client can open it.
- [x] #28 6.5 Add explicit presentation-only mutation exposure while preserving read-only defaults and approval exclusions; verify enabling the editor never enables unrelated writes and a non-UI client can generate, inspect, edit, and export with structured results.
- [x] #29 6.6 Document host registration, client capability fallback, write opt-in, bridge security, and transcript reopening; verify the documented composition works with the actual installed native APIs rather than only generated schemas.
- [x] #30 7.1 Compose the native editor/viewer primitives with filmstrip, slide ordering, native element controls, alignment/distribution, notes, preview, and own-history undo/redo; verify element-level editing tests without importing Studio controller, chrome, rooms, or account features.
- [x] #31 7.2 Scope editor state by document and fresh in-memory mount identity, keeping request IDs distinct; verify two instances with identical copied session storage cannot share pending edits/history or retire each other during reconnect and disposal.
- [x] #32 7.3 Implement request-based loading/saving, focus refresh, and explicit conflict reconciliation that preserves unsaved local work; verify more than eight instances can read/save/inspect exports without room streams and delayed responses cannot change another deck or instance.
- [x] #33 7.4 Add accessible inline preview and host-owned expanded editing with narrow-layout behavior, focus restoration, and host-themed controls; verify keyboard and responsive browser tests plus unmount/reopen state handling without external navigation.
- [x] #34 7.5 Document save/conflict/undo behavior and the absence of live collaboration/sharing; verify UI fixtures expose actionable conflict and error state rather than indefinite spinners or access-request flows.
- [x] #35 8.1 Add native Mastra export workflows pinned to accepted revision, brand, assets, and options with idempotent start/status/cancel operations; verify edits during export cannot change its input and duplicate starts resolve to the existing operation.
- [x] #36 8.2 Integrate editable PPTX construction, PDF through an injected configured browser, self-contained HTML, and portable native bundle import/export; verify native PowerPoint elements, offline asset completeness, native object round-trip, and accurate format-specific fidelity reports.
- [x] #37 8.3 Run rendering/packaging outside browser UI and host request/event-loop work using existing lifecycle facilities, bounded capacity, and disposable scratch; verify a controlled stalled render permits concurrent editing/status requests and completion, failure, and cancellation all clean scratch resources.
- [x] #38 8.4 Enforce finite overall/stage/renderer deadlines and cancellation with transactional attempt/publication fencing; verify fake-clock and controlled-promise cases for hung workers, cancellation/completion races, expired attempts, and late completion cannot expose success.
- [x] #39 8.5 Implement bounded independent observer requests/retries, reconnectable unknown status, strict terminal response validation, and restart reconciliation; verify hung status requests, malformed success without report/artifact, lost acknowledgment, and restart during rendering never leave endless exporting or mislabel observer failure as job failure.
- [x] #40 8.6 Persist complete artifacts through authorized filesystems and resolve downloads from durable references; verify cross-scope denial, retained historical download after temporary URL expiry, no local path/public URL leakage, and no partial artifact published as success.
- [x] #41 8.7 Document capability discovery, renderer setup without on-demand installation, fidelity/font restrictions, timeout/cancel/retry semantics, and recovery; verify missing renderer/font fixtures preserve available authoring and native/HTML alternatives without invoking installers.
- [x] #42 9.1 Add an opt-in synthetic host demo using two approved fixture brands with native agent generation, embedded manual editing, agent follow-up, brand round-trip, and all supported exports; verify it runs without a Turboslide server, scratch checkout, separate login, or public sharing.
- [x] #43 9.2 Run cross-instance/multi-tab acceptance covering copied storage, more than eight editors, concurrent mutation/generation/undo, export while editing, host restart, and database/filesystem failure; verify no lost accepted writes, cross-tab retirement, indefinite observer state, or late artifact publication using deterministic events and fake clocks for correctness.
- [x] #44 9.3 Run published-package/browser-boundary checks, actual MCP discovery/resource/action integration, export fidelity fixtures, affected builds/tests, generated freshness, and documentation link checks; verify capability scenarios are covered and report unrelated failures without modifying their owners.
- [x] #45 9.4 Verify opt-in rollout and rollback in the demo: disable registrations/new starts, drain or cancel native work, retain saved content/artifacts, and re-enable; verify no destructive migration, automatic prototype import, or unsupported-version resave occurs.
- [x] #46 10.1 Package the full native streaming MCP integration as an AppKit plugin using Mastra's native client and proxy APIs, retaining host authentication without an additional presentation approval gate.
- [x] #47 10.2 Start configured native sidecars on random loopback ports and use the existing core process-tree shutdown on setup failure and teardown; verify native progress isolation tests and live reload cleanup.
- [x] #48 10.3 Move saved catalog/viewer/PDF routes and browser contracts to their owning packages, isolate the lightweight saved-viewer entrypoint, and verify selected-id viewing/export plus packed offline resources.
- [x] #49 10.4 Package scratch-derived authoring/design skills, expose saved-brand tools and streaming events to root chat, and exclude streaming tools from Code Mode through producer metadata rather than synchronized name lists.
<!-- AC:END -->
