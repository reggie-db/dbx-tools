---
id: doc-135
title: 2026-12-03-migrate-model-catalog-0-3-0 - proposal
type: other
created_date: '2026-12-11T22:44:41Z'
updated_date: '2026-12-11T22:58:36Z'
---
> Imported supporting material for [TASK-8](../../../../tasks/task-8%20-%202026-12-03-migrate-model-catalog-0-3-0.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

`@dbx-tools/dbx-model-catalog` 0.3.0 replaces the embedded snapshot and session wrapper with one asynchronous catalog client that owns public catalog loading, workspace endpoint normalization, exact matching, enrichment, provenance, and caching. dbx-tools must migrate now because its current imports were removed and its parallel workspace discovery implementation duplicates behavior now owned by the catalog package.

## What Changes

- Upgrade the generated dependency catalog to `@dbx-tools/dbx-model-catalog@^0.3.0` and regenerate the workspace manifests and lockfile.
- Replace `connectModelCatalog` and `@dbx-tools/dbx-model-catalog/snapshot` usage with `createModelCatalogClient` and catalog files committed only where deterministic tests require fixtures.
- Adopt the catalog-owned workspace effective-catalog client for endpoint listing, normalization, exact public-record matching, field provenance, refresh, persistence, stale-on-error behavior, and eviction.
- Keep dbx-tools-owned fuzzy ranking, model classes, routing aliases, embedding-dimension probes, reasoning learning, and selection policy layered on the catalog results.
- **BREAKING**: remove dbx-tools endpoint-discovery and cache surfaces that duplicate the 0.3.0 client, updating every in-repository caller to the catalog-owned API rather than retaining compatibility wrappers.
- Update model, gateway, Mastra, web-search, shared-contract, documentation, and test coverage for asynchronous catalog access and the absence of an npm-bundled snapshot.

## Capabilities

### New Capabilities

- `workspace-model-catalog`: Defines how dbx-tools loads public model metadata, overlays accessible Databricks Serving Endpoints, preserves local selection policy, and behaves when catalog or workspace refreshes fail.

### Modified Capabilities

None.

## Impact

- **Dependency owner:** `projenrc/catalog.ts`, generated workspace manifests, and `bun.lock` move from catalog 0.1.9 to 0.3.0.
- **Runtime owner:** `packages/js/node/model` stops owning endpoint transport, normalization, catalog joining, and endpoint-cache policy; it retains dbx-tools-specific ranking and probes.
- **Callers:** AppKit Mastra, model gateway, web search, search, and the model client consume the catalog client or dbx-tools policy functions over catalog-enriched summaries.
- **Contracts:** `@dbx-tools/shared-model`, `@dbx-tools/shared-model-gateway`, and `@dbx-tools/shared-mastra` continue using catalog-owned schemas from the browser entry point.
- **Tests and docs:** snapshot-based tests move to committed schema-v16 fixtures or client-backed helpers, and package documentation reflects the new ownership and asynchronous lifecycle.
