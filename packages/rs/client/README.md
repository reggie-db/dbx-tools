# `dbx-tools-client`

Generated Rust clients for Databricks workspace, account, and data-plane APIs.

## Key Features

- Covers every published modular Databricks API SDK package.
- Exposes one `progenitor` client module per API to prevent schema collisions.
- Builds from committed, validated OpenAPI 3.0.3 documents.
- Pins one modular SDK version for reproducible generation.
- Discovers standard Databricks authentication by default or accepts
  `DatabricksAuthOptions`.
- Transparently retries generated and raw requests once after refreshing a
  rejected token.
- Uses `progenitor` only from `build.rs`; published runtime code uses
  `progenitor-client`.

## Use

```rust
use dbx_tools_client::Client;

let client = Client::new().await?;
let jobs = &client.jobs;
```

Use `Client::with_options(options)` for explicit
profile, App OBO, App service-principal, M2M, or PAT configuration.

Use `Client::from_auth_with_client` when requests need pre-resolved
authentication and a configured `reqwest::Client`. Every service client receives a clone of that handle,
sharing its connection pool, TLS state, and default headers.

## Generate

From the repository root:

```sh
bun run openapi
```

The Node generator writes validated JSON under `assets/openapi`. `build.rs`
expands those documents into `OUT_DIR/generated.rs`, so generated Rust source
is never committed.

## Modules

Each child module is named after its modular SDK package, with hyphens converted
to underscores. Examples include `jobs`, `modelserving`, `postgres`,
`statementexecution`, `uc_catalogs`, and `vectorsearch`.
