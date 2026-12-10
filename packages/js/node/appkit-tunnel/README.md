# @dbx-tools/appkit-tunnel

Add passwordless access and supervised Portr or FRP clients to an AppKit
application. The plugin integrates request tracing, cache-backed signing keys,
and Lakebase authentication storage with the application's lifecycle.

For arbitrary local ports without AppKit, use the
[CLI tunnel workflow](../../cli/dbx-tools#expose-an-existing-port).

## Quick start

```ts
import { server } from "@databricks/appkit";
import { appkit } from "@dbx-tools/appkit";
import { authGate, tunnelInterceptor } from "@dbx-tools/appkit-tunnel";
import { email } from "@dbx-tools/email";

await appkit.createApp({
  plugins: [server(), email(), authGate({ allow: ["example.com"] })],
  interceptor: tunnelInterceptor({ transport: "frp" }),
});
```

Configure the public domain, transport credentials, and SMTP delivery through
the existing tunnel and email settings. The interceptor uses the AppKit listen
port and computed workspace host. It schedules tunnel startup without blocking
application startup, retries failed clients through the shared supervisors, and
stops managed clients during shutdown. A client that finishes starting after
shutdown is stopped rather than retained.

The gate and interceptor are separate: the plugin protects requests, while the
interceptor exposes the application's listener. Both may be registered when no
tunnel is configured; the interceptor starts no unconfigured clients.

In development, `authGate()` adds its configured public tunnel hostnames to
Vite's allowed hosts through AppKit's native Vite plugin hook. Existing allowed
hosts are preserved; no Vite configuration override is needed. Restart the
development server after changing tunnel domains. Externally managed tunnel
routes still need their hostname configured in the application or upstream
Host rewriting enabled on the route.

## Authentication and storage

Configure the gate with `AuthGateConfig` and native AppKit plugin settings.
Better Auth manages users, OTPs, sessions, passkeys, and rate limits. See the
[runtime authentication guide](../tunnel#authentication-and-sessions) for shared
request and session behavior.

At AppKit setup completion, the plugin obtains the native `lakebase()`
service-principal configuration through `getPgConfig()` and opens a dedicated
PostgreSQL pool. This uses AppKit's supported manual-pool API rather than its
routing-pool facade, which does not satisfy Better Auth's native pool contract.
The plugin closes its pool on startup failure and shutdown without closing the
application's pool. Request-scoped user context does not change the storage
identity. With automatic
storage selection, SQLite is the fallback. Container-local SQLite cannot
preserve authentication records across redeployment; use explicit Lakebase
storage for hosted applications that require durability:

```ts
authGate({ storage: "lakebase", schemaName: "app_auth", allow: ["example.com"] });
```

The plugin uses AppKit's brand context unless an explicit gate brand name is
configured. The default OTP sender uses the shared email transport and its
system-sender policy. A custom `sendCode` callback replaces delivery without
changing the authentication runtime.

### Machine access

```ts
authGate({ allow: ["example.com"], jwtSecretName: "MACHINE_SIGNING_KEY" });
```

The plugin shares the CLI's [named JWT key policy](../tunnel#machine-access-with-a-named-jwt-key),
including configuration lookup, startup validation for malformed keys, and
per-request HS256 bearer authentication. Signing-key lookup reads only Databricks
Secrets through `@dbx-tools/auth` and native fetch, using the tunnel subdomain
as the first secret scope. If that scope has no readable key, or no public
domain is available, lookup uses `CONFIG_SECRET_SCOPE` (including its
`DBX_TOOLS_` alias) or the dash-tokenized project scope. If neither has a key,
JWT bypass is disabled and passwordless-session authentication remains required.

Configured workspace profiles and deployed App credentials use the shared auth
lifecycle. A similarly named environment variable cannot replace the secret.
The plugin does not create secrets.
The bypass key is separate from the passwordless-session signing key
and is never persisted by the plugin.

## Keep sessions across restarts

A configured `TUNNEL_AUTH_JWT_SECRET` wins over cache-backed key storage. Without
it, the plugin reuses a key from AppKit's configured cache for the shared key
lifetime. Persistent cache storage preserves that key across process restarts;
an in-memory cache does not. If the cache is unavailable, the plugin logs a
warning and uses an ephemeral key, so existing sessions cannot survive restart.

Cache writes are not conditional. A post-write reread can adopt a concurrent
value but does not guarantee agreement between replicas. Configure one shared
secret when replicas must issue mutually valid sessions.

`TUNNEL_AUTH_SESSION_CUTOFF` invalidates sessions issued before the configured
instant and scopes generated keys to that cutoff.

## Request mounting and tracing

The plugin installs hosted authentication endpoints and authorization checks
before application handlers.

Only configured public tunnel hosts are gated. Platform front-door requests and
other hosts retain their existing policy. The gate injects verified user identity
headers, not Databricks credentials. Existing AppKit identity handling therefore
uses service-principal access for tunnel sessions without an access token.

AppKit request traces include the tunnel transport and subdomain tags.

## Azure FRP

The interceptor uses the same FRP resolution and managed lifecycle as the CLI.
Existing Azure WSS/control endpoints, credentials, public-domain configuration,
and prefix stripping remain supported without an AppKit-specific transport.
See [FRP path routing](../tunnel#azure-frp-and-path-routing) for routing constraints.

## Modules

- `plugin`: `authGate`, `AuthGatePlugin`, and native plugin configuration.
- `interceptor`: AppKit startup and shutdown around shared tunnel clients.
- `gate`: Express mounting and native request trace-tag injection.
- `signingKey`: AppKit cache-backed signing keys.
