# @dbx-tools/appkit

Configure Databricks AppKit before plugin startup and use typed request context,
plugin lookup, Lakebase setup, and SDK cancellation from backend code.

## Quick start

```ts
import { lakebase, server } from "@databricks/appkit";
import { appkit } from "@dbx-tools/appkit";

await appkit.createApp({
  plugins: [server(), lakebase()],
});
```

The wrapper resolves enabled configuration and OTLP endpoints before AppKit
initializes telemetry and plugins, then preserves AppKit's typed plugin export
map.

In development, `createApp()` silences Vite output unless `LOG_LEVEL=debug`.
Debug logging leaves the application's Vite logger configuration unchanged.
This policy does not change backend logging or standalone Vite builds.

## Wait for Lakebase at startup

When auto-configuration resolves a Lakebase host, AppKit waits for a PostgreSQL
connection and a successful `SELECT 1` before provisioning grants or starting
plugins. The first connection can wake an `IDLE` endpoint. AppKit retries failed
probes for up to 120 seconds and stops early if the endpoint reports a terminal
state.

Set `DBX_TOOLS_APPKIT_LAKEBASE_READY_TIMEOUT_MS` in the environment or `.env`
to change the total wait in milliseconds. Set it to `0` to skip the readiness
check. This setting does not change the native plugin's connection timeout.

## Export the resolved environment

`dbx appkit env` is built from `autoConfigure` and these helpers from
`@dbx-tools/appkit/auto-configure`:

```ts
import {
  autoConfigure,
  diffEnv,
  formatEnvExport,
  snapshotEnv,
} from "@dbx-tools/appkit/auto-configure";

const before = snapshotEnv();
await autoConfigure({ autoConfigure: "env" });
process.stdout.write(formatEnvExport(diffEnv(before, snapshotEnv()), "export"));
```

## Deliver a Lakebase connection to a sidecar

Enable the authenticated connection endpoint on the existing native AppKit server:

```ts
import { lakebase, server } from "@databricks/appkit";
import { appkit } from "@dbx-tools/appkit";

await appkit.createApp({
  plugins: [server(), lakebase()],
  lakebaseCredentials: {
    bearerTokenFile: "/run/secrets/lakebase-broker.token",
  },
});
```

The endpoint is disabled when `lakebaseCredentials` is omitted. Both native
plugins are required. Startup captures one native `getPgConfig()` result and
reuses its password provider, including native credential refresh and concurrent
refresh deduplication. No additional workspace identity or endpoint is resolved
per request.

The sidecar calls the AppKit server directly over loopback, without using the
application's public Databricks Apps URL. Send the broker bearer token:

```http
POST /api/lakebase/connection
Authorization: Bearer <broker-token>
Content-Type: application/json

{}
```

The body may also be absent. Query parameters and nonempty request objects are
rejected. The response contains the app's configured target and current password:

```json
{
  "host": "ep-example.database.example.com",
  "port": 5432,
  "database": "app_data",
  "user": "app-service-principal",
  "password": "<current-password>",
  "sslmode": "verify-full",
  "uri": "postgresql://app-service-principal:<encoded-password>@ep-example.database.example.com:5432/app_data?sslmode=verify-full"
}
```

`database` is the decoded database name encoded in the URI path. There is no
separate password endpoint and no expiry field: the native password provider
does not expose expiry metadata. Obtain a new connection response when opening
connections that need fresh credentials; the returned password and URI are not
permanent.

Only the broker bearer token is needed for this direct, same-application call.
Databricks Apps platform OAuth is not part of this connection flow. Authentication
is required even on loopback; forwarded user identity cannot bypass it or select
the database identity.

Broker-produced success and error responses use `Cache-Control: no-store`.
Missing or incorrect tokens receive `401` with `WWW-Authenticate: Bearer`;
invalid requests receive `400`, other methods receive `405`, and provider
failures receive a sanitized `503`. Native JSON parsing runs before this
route, so malformed or oversized JSON can produce native errors outside those
broker response guarantees.

Treat possession of the broker token as permission to obtain the app's database
credential. Use TLS for remote HTTP transport. Native database TLS must use
certificate verification (`sslmode: verify-full` in the response) or be explicitly
disabled (`disable`). Custom TLS options and non-verifying TLS fail startup
rather than silently changing driver-dependent TLS behavior in a portable URI.

The token file is loaded once at startup. Missing or empty files are initialized
with secure permissions; existing nonempty files are preserved and repaired to
mode `0600`. New parent directories use mode `0700`. Permission repair requires
a writable/chmod-compatible secret mount. Creation notices omit the token and
its path. Pre-provision the same token across replicas, and restart processes
after rotating it; hot reload is not supported.

## Provision a plugin connection consumer

Plugins can discover native `lakebase()` in their AppKit context and create a
connection endpoint during `setup:complete`, before the server starts:

```ts
import { lakebaseCredentials } from "@dbx-tools/appkit";

const connection = lakebaseCredentials.createConnectionEndpoint(app, { consumerId: "slides" });
// After the native server listens, pass these to the same-application child:
const endpoint = connection.getUrl();
const bearerToken = connection.bearerToken;
// Revoke when that consumer stops:
connection.revoke();
```

`app` is the native service API with server and Lakebase exports. Each call mints
exactly one random bearer token. Its handle reuses that token for every request,
and revokes only that consumer's access, including pending credential delivery.
Consumers share one route and one captured native password provider. The optional
`consumerId` is a short lowercase identifier included in startup diagnostics;
logs never contain the token. Keep the handle server-side and supply its token
through the child environment, not browser config or command-line arguments.
This mode needs no token file and can coexist with the persistent-token option.

For consumers that launch lazily, call
`lakebaseCredentials.prepareConnectionEndpoint(app)` during `setup:complete`.
It captures the native provider and installs the route before the HTTP listener
starts, without minting or authorizing a token. After storage preparation
succeeds, `createConnectionEndpoint` can authorize the consumer on first use.
Broker lookup and password resolution use the application service scope even
when first use occurs inside a caller-scoped agent turn. They do not change
the caller identity or authorize caller-owned workspace operations.

### Prepare dedicated plugin storage

```ts
import {
  captureServicePrincipalPool,
  lakebaseCredentials,
  prepareLakebaseSchema,
} from "@dbx-tools/appkit";

const pool = captureServicePrincipalPool(app.lakebase.pool);
await prepareLakebaseSchema(pool, { schema: "plugin_storage" });
const connection = lakebaseCredentials.createConnectionEndpoint(app, {
  consumerId: "my-plugin",
});
```

Prepare storage before authorizing its connection consumer. The helper reuses
the captured native service pool and creates the dedicated schema if absent.
Its writers are the owner and explicitly authorized writer roles of the
application storage schema (`appkit`, or `accessSchema`). It excludes read-only
roles and `PUBLIC`. Schema and object grants include delegation so either
application identity can normalize permissions on a later launch; default
privileges apply to future objects created by the connecting role.

Preparation uses a transaction and schema-scoped advisory lock. Missing source
storage, insufficient permissions, or ineffective grants fail the operation
instead of publishing credentials for partly configured storage. No grants
outside the destination schema are changed. Unlike the best-effort
`createApp.lakebaseProvisionTargets` pass, this operation can run in a deployed
app and does not resolve a second database identity.

## Choose whose credential a tool uses

`withCaller` runs one tool call with the credential its policy allows and opens
AppKit's caller scope around it, so AppKit plugins inside see the same user:

```ts
import { withCaller } from "@dbx-tools/appkit";

const warehouses = await withCaller(
  toolContext,
  { tool: "list_warehouses", policy: "obo-required" },
  ({ client }) => listWarehouses(client),
);
```

`toolContext` is the context your agent host passes to the tool, and
`listWarehouses` stands for your own function.

| Policy              | Credential                                                   |
| ------------------- | ------------------------------------------------------------ |
| `obo-required`      | The signed-in user. Fails when the request has none.         |
| `obo-preferred`     | The signed-in user, or the app when the request has no user. |
| `service-principal` | The app.                                                     |

A user credential that expires or is rejected is never replaced by the app's.
Inside a host that can suspend tools, such as
[AppKit Mastra](../../../../docs/appkit-mastra.md#user-credentials-in-long-runs),
the call pauses until the user continues. Elsewhere it throws
`ReauthRequiredError`. Outside an agent host, pass `undefined` as the context to
use AppKit's current caller.

## Choose native AppKit or this package

Use native AppKit when required environment values already exist before
`createApp()`. Use this package when startup must resolve Lakebase settings,
bundle or application configuration, sibling plugins, request context outside
handlers, or Databricks SDK cancellation.

The [AppKit backend guide](../../../../docs/appkit-backend.md) covers
auto-configuration, filesystem caching, Lakebase grants, identity selection,
execution context, and plugin lookup.

## Development skill cache

In `NODE_ENV=development`, the files-cache plugin can persist reads that the
workspace skill owner explicitly marks for restart recovery. The cache remains
memory-only in production and does not persist credentials, request contexts,
or filesystem clients.

Persisted values live in the dbx-tools user cache under the current project and
the `appkit-files` scope. Saved discoveries remain readable after their freshness
deadline and across backend restarts. Restored reads return immediately while
the loading cache refreshes them in the background. A failed refresh retains the
last successful value; explicit filesystem invalidation still removes it.
Delete that cache file to force a cold local skill reload.

Disk keys hash the workspace host, attributed user, optional workspace, and
filesystem cache key. Reads without persistence retain their normal hard TTL.

## Reference

- [Generated API reference](https://docs.dbx.tools/api/appkit/)
- [AppKit Mastra integration](../appkit-mastra)
- [Lakebase runtime](../lakebase)
