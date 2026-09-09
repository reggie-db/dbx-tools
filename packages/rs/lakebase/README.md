# dbx-tools-lakebase

Lakebase address parsing, resource discovery, and database credentials.

```rust
use dbx_tools_core::DatabricksAuthOptions;
use dbx_tools_lakebase::{parse_lakebase_address, LakebaseClient};

let target = parse_lakebase_address("projects/example")?;
let client = LakebaseClient::with_auth_options(DatabricksAuthOptions::default());
let resolved = client.resolve_lakebase(None, &target).await?;
```

The crate uses the generated `client.postgres` and `client.scim` services from
`dbx-tools-client` for authenticated Databricks API lookups and pagination.
Address parsing is also published through the dedicated
`@dbx-tools/lakebase-rs` and `dbx-tools-lakebase-rs` binding packages.
