# @dbx-tools/lakebase

Resolve a Databricks Lakebase target into the host, database, and user a
PostgreSQL client needs, then request a short-lived database credential. The
package gives Node and Bun applications a profile-aware path from a project
name or resource URL to connection-ready values. When the target is a Lakebase
path or URL without a chosen database, discovery picks the branch default
(`status.default`, then Lakebase's provisioned `databricks_postgres`) instead of
PostgreSQL's generic `postgres` database.

## Quick start

```ts
import { LakebaseClient, parseAddress } from "@dbx-tools/lakebase";

const client = new LakebaseClient({ profile: "PROFILE" });
const resolved = await client.resolve(parseAddress("projects/example"));
const password = await client.generateDatabaseCredential(resolved.endpoint);

const connection = {
  host: resolved.host,
  port: resolved.port,
  database: resolved.database,
  user: resolved.user,
  password,
  ssl: { rejectUnauthorized: true },
};
```

Pass the resolved values to `pg`, Drizzle, an ORM, or another PostgreSQL client.
Request a credential when opening an upstream connection. The client reuses the
token until two minutes before the API's `expire_time`, coalesces concurrent
refreshes, and never persists database passwords.

## Choose a Lakebase integration

- Use native AppKit `lakebase()` for request-aware pools inside a Databricks
  App.
- Use [@dbx-tools/appkit](../appkit) when Lakebase environment values must be
  resolved before AppKit plugins initialize.
- Use this package for profile-aware discovery and credentials in standalone
  Node or Bun code.
- Use [dbx lakebase-proxy](../../cli/dbx-tools) when an external PostgreSQL
  client needs a local loopback URL.

## Choose a target

`parseAddress()` accepts project IDs, canonical project and branch resources,
endpoint or database resources, endpoint hostnames, and PostgreSQL URLs:

```ts
parseAddress("my-project");
parseAddress("projects/my-project/branches/production");
parseAddress("ep-example.database.cloud.databricks.com");
parseAddress("postgresql://host/database?sslmode=require");
```

Use `requireAddress()` when invalid input should fail immediately. Use
`parseResourcePath()` when the caller must provide a canonical Lakebase resource
path rather than any supported address form.

## Select authentication

Pass a Databricks profile to `LakebaseClient` when a local application must use
a specific workspace:

```ts
const lakebase = new LakebaseClient({ profile: "PROFILE" });
```

In a Databricks App, ambient app authentication remains available. A startup
user supplied to `resolve()` or `generateDatabaseCredential()` is treated as a
profile only when it exactly matches a configured local profile. An explicit
client profile always wins.

## Run the local proxy in-process

`@dbx-tools/lakebase/proxy` is the loopback PostgreSQL proxy behind
`dbx lakebase-proxy`. Install the optional peer
[@dbx-tools/postgres](../postgres) to use this entrypoint.

```ts
import { LakebaseProxy } from "@dbx-tools/lakebase/proxy";

const proxy = new LakebaseProxy({ listen: "127.0.0.1:5433", profile: "PROFILE" });
await proxy.listen();
// Connect any PostgreSQL client, then stop the listener.
await proxy.close();
```

## Build a proxy URL

`connectionUrl()` formats the local URL expected by
[dbx lakebase-proxy](../../cli/dbx-tools):

```ts
import { connectionUrl } from "@dbx-tools/lakebase";

connectionUrl("projects/my-project", "localhost", 5432);
// postgresql://localhost:5432/projects/my-project?sslmode=disable
```

## API reference

- `address` parses supported targets and formats local proxy URLs.
- `client` discovers Lakebase resources and creates database credentials.
