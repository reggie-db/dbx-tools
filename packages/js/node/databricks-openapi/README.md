# `@dbx-tools/databricks-openapi`

Deterministic OpenAPI generation from Databricks modular JavaScript SDK
packages.

## Key features

- Resolves each SDK through its public `v1`, `v2`, or `v3` export.
- Extracts HTTP operations and Zod wire schemas with `oxc-parser`.
- Discovers API inputs from the package's pinned `@databricks/sdk-*`
  development dependencies, excluding SDK support packages.
- Expands ambiguous resource paths from the matching versioned SDK declaration
  comments.
- Supports narrow, source-cited YAML overrides for raw response details.
- Validates OpenAPI 3.0.3 before and after Speakeasy optimization.
- Leaves Rust expansion to the client crate's `build.rs`.
- Commits all JSON contracts as one transactional batch.
- Preserves byte-identical files so Cargo does not rerun client generation.
- Preserves every existing output when extraction, validation, optimization,
  or artifact staging fails.

The generator is Databricks-specific and intentionally lives outside
`@dbx-tools/projen`. This repository prepends its one-shot CLI to the existing
`openapi` task through `.projenrc.ts`.

## Generate

```sh
bun run openapi
```

`src/inputs.ts` pins one modular SDK version and owns the short support-package
exclusion list. The current dependency inventory contains 82 packages,
including Model Serving, Postgres, Jobs, Pipelines, Files, Genie, SQL, compute,
Unity Catalog, identity, Apps, sharing, and account proxy services exposed
alongside workspace APIs.

Every OpenAPI document is written under
`packages/rs/client/assets/openapi/<api>/openapi.json`. The Rust crate expands
one client module per API into Cargo's `OUT_DIR`. No generated Node package,
Node client, or committed expanded Rust source is created. SDK packages and
`progenitor` are generator inputs and do not become Rust runtime dependencies.

## Overrides

`openapi-overrides.yaml` accepts only operation status, media type, and raw
response shape corrections. Every entry requires a reason and an upstream
source reference. Generation fails when an override no longer matches an
operation.

## Modules

- `config` resolves SDK inputs and overrides.
- `inputs` discovers API packages from pinned dependencies and owns exclusions.
- `ast` extracts HTTP operations and wire schemas.
- `overrides` applies narrow raw response and media-type corrections.
- `render` emits deterministic OpenAPI 3.0.3.
- `artifacts` validates, optimizes, and commits JSON outputs.
- `generator` coordinates one complete transactional generation.
- `cli` runs the configured one-shot generator.
