---
id: doc-134
title: 2026-12-03-migrate-model-catalog-0-3-0 - design
type: other
created_date: '2026-12-11T22:44:40Z'
updated_date: '2026-12-11T22:58:36Z'
---
> Imported supporting material for [TASK-8](../../../../tasks/task-8%20-%202026-12-03-migrate-model-catalog-0-3-0.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See `proposal.md` for motivation and `specs/workspace-model-catalog/spec.md` for the behavior contract.

The current `@dbx-tools/model` integration was built against catalog 0.1.9. It keeps a bundled `ModelCatalogIndex`, downloads a replacement through `connectModelCatalog`, lists Serving Endpoints itself, normalizes SDK and REST variants, joins them to public records, probes embeddings, and persists a second principal-scoped endpoint cache. Catalog 0.3.0 removes the session and snapshot APIs and now owns the public source, workspace overlay, exact matching, provenance, refresh, persistence, stale fallback, and eviction.

dbx-tools still owns behavior the catalog intentionally does not: fuzzy human-name resolution, model-class selection, optimization policy, protocol service aliases, embedding-dimension invocation probes, and reasoning learned from upstream errors. The migration must preserve that layer without wrapping or copying the new catalog client.

## Goals / Non-Goals

**Goals:**

- Make catalog 0.3.0 the only owner of public loading, workspace listing, endpoint normalization, exact matching, overlay provenance, and workspace cache lifecycle.
- Keep dbx-tools ranking and routing as pure transformations over catalog-owned records and effective endpoints.
- Remove deleted imports and parallel cache/normalization code instead of adding compatibility aliases.
- Keep catalog lifecycle explicit at existing asynchronous service boundaries.
- Provide deterministic offline tests without restoring a production bundled snapshot.

**Non-Goals:**

- Add fuzzy matching, model classes, embedding probes, or protocol routing to the catalog package.
- Preserve removed dbx-tools discovery APIs solely for downstream compatibility; the monorepo changes in lockstep.
- Make catalog discovery invoke models other than the existing optional embedding-dimension probe.
- Add a second fallback catalog or copy catalog generation logic into dbx-tools.

## Decisions

### D1. Consumers own catalog clients; dbx-tools owns pure adapters and policy

Long-lived consumers that already own workspace authentication will create `ModelCatalogClient` instances directly with `createModelCatalogClient`. `@dbx-tools/model` will accept catalog results or records in its pure ranking, summary, pricing, and reasoning-policy functions. It will not expose a session wrapper, proxy client, or second workspace cache.

Existing asynchronous constructors and plugin initialization paths will load the required client before serving model-dependent operations and close it during existing shutdown hooks where ownership is long-lived.

**Alternative: keep `listServingEndpoints()` as a wrapper around the new client.** Rejected because the catalog now owns the same listing and cache contract, and repository policy prohibits parallel or compatibility owners for installed functionality.

### D2. Convert an effective catalog into the existing wire summary once

A pure adapter in `@dbx-tools/model` will derive `ServingEndpointSummary` values from `EffectiveModelCatalog.endpoints` and matching effective records. It will map catalog-owned fields according to the upstream migration contract, then add only dbx-tools-owned values:

- model class and rank policy;
- protocol-specific `serviceNames`;
- reasoning effort convenience fields;
- optional embedding dimensions measured after discovery.

Unmapped custom endpoints remain visible only to code that explicitly inspects effective endpoint state; they are not assigned an invented chat type or inserted into searchable summaries.

**Alternative: preserve `_ranking.normalizeEndpoints()`.** Rejected because catalog 0.3.0 now owns normalization and publishes shared fixtures for its behavior.

### D3. Remove synchronous global catalog lookup

The bundled snapshot previously made arbitrary record lookup synchronous. With no snapshot in 0.3.0, catalog-dependent request paths will resolve records through an already-loaded `ModelCatalogClient` or use the `catalog` record attached to an endpoint summary. Pure pricing, reasoning, limits, and routing helpers will take a resolved record or enriched endpoint instead of reaching into hidden global catalog state.

The learned-reasoning cache remains global because it is dbx-tools-owned runtime state and does not duplicate catalog data.

**Alternative: build a new module-global identity index after downloading the catalog.** Rejected because that recreates the catalog's exact matching owner and makes readiness implicit.

### D4. Preserve fuzzy resolution after effective discovery

The current fuzzy scorer, class ceilings, `optimizeFor` behavior, protocol service aliases, and policy inheritance remain in `@dbx-tools/model`. They operate on effective summaries after catalog exact matching. Catalog fields remain factual; family-based defaults remain visibly dbx-tools policy and do not mutate catalog records.

**Alternative: use catalog search for every loose query.** Rejected because catalog search covers published metadata while dbx-tools must rank accessible workspace endpoints and honor its class and routing constraints.

### D5. Use small committed schema-v16 fixtures for deterministic tests

Tests that currently import `bundledModelCatalogIndex` will use a small committed `catalog.json` and matching `search-index.json`, loaded through the public client API. The fixture will include only records needed by dbx-tools tests and will validate through catalog-owned parsers. Production packages will not ship or import those files.

**Alternative: test against the published URLs.** Rejected because routine unit and build lanes must remain deterministic and offline-capable.

## Risks / Trade-offs

- **Async catalog access propagates through request code** → Resolve records at existing async boundaries and pass records or enriched endpoints into synchronous policy helpers.
- **Removed public dbx-tools helpers may affect external consumers** → Treat this as the required breaking migration, update package documentation and all in-repository callers, and avoid deprecated shims under the lockstep policy.
- **Catalog-owned matching changes endpoint visibility** → Add fixtures for matched, sparse unpublished, and unmapped custom endpoints and assert that unknown capabilities stay unknown.
- **Network catalog loading can fail on a fresh machine** → Use catalog-owned status and cached payload behavior; do not claim workspace accessibility when only the public catalog is available.
- **Embedding probes are no longer part of discovery** → Keep the probe as an explicit optional dbx-tools enrichment after effective catalog loading.

## Migration Plan

1. Upgrade the Projen-owned catalog dependency and synthesize generated manifests and the lockfile.
2. Add deterministic schema-v16 fixtures and catalog-client test helpers.
3. Replace snapshot/session metadata access with explicit catalog clients and record-passing policy helpers.
4. Replace dbx-tools endpoint transport, normalization, and cache code with effective-catalog adaptation plus optional embedding probes.
5. Update every in-repository consumer, export, README, and generated API surface in the same change.
6. Run focused model, gateway, Mastra, web-search, shared-contract, Projen, documentation, and lockfile validation, then broaden to the repository build lanes required by the changed surface.

Rollback is a source rollback to catalog 0.1.9 and the prior generated lockfile. No persisted dbx-tools data requires migration; the catalog-owned workspace cache uses its own versioned contract and can be evicted independently.
