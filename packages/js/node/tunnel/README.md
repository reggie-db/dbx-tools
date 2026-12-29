# @dbx-tools/tunnel

Expose a local HTTP or WebSocket port through Portr or FRP, with process
supervision, request authorization, and a passwordless gate. Standalone use
does not start AppKit or require Databricks credentials.

Use [@dbx-tools/appkit-tunnel](../appkit-tunnel) to mount the same gate and tunnel
clients inside an AppKit application. Use the
[CLI tunnel commands](../../cli/dbx-tools#expose-an-existing-port) to expose any
existing local application without adding a plugin to it.

## Expose an existing port

Install [@dbx-tools/cli](../../cli/dbx-tools), configure the Portr token and SMTP
delivery, then run:

```sh
dbx tunnel http 6767 --subdomain my-app --portr-server apps.example.com --allow example.com
```

The upstream can restart or remain offline without unregistering the public
route. Offline HTTP requests receive 502. The proxy preserves the public Host
and Origin by default, and forwards the public hostname in `x-forwarded-host`.
It reconstructs `x-forwarded-proto` and `x-forwarded-port` from the configured
public origin for both HTTP and WebSocket requests, rather than reporting the
local HTTP hop. These values cannot be overridden by incoming forwarded headers.
Forwarded client IP describes the immediate socket peer; it does not attest to
an internet client's address. With no configured public origin, forwarded
metadata describes the local connection instead.

For development servers such as Vite that reject the public Host, enable
loopback Host and same-origin Origin rewriting:

```sh
dbx tunnel http 5173 --subdomain my-app --rewrite-upstream-host --allow example.com
```

For persistent multi-route Portr service operation, registration, private route
storage, authentication storage, and generated option references, see the
[CLI guide](../../cli/dbx-tools#keep-multiple-portr-routes-registered).

## Run the standalone commands in-process

`@dbx-tools/tunnel/standalone` holds everything behind `dbx tunnel`: `runTunnel`
and `runTunnelHttp` open the gate proxy and the selected transport,
`tunnelStatus` resolves the configuration with tokens removed, and
`registerTunnelRoute`, `listTunnelRoutes`, and `serveTunnelRoutes` manage saved
routes. `TunnelOptionsSchema`, `TunnelRouteSchema`, and `TunnelStoreConfigSchema`
validate their inputs.

```ts
import { runTunnelHttp, TunnelCommandOptionsSchema } from "@dbx-tools/tunnel/standalone";

await runTunnelHttp(
  TunnelCommandOptionsSchema.parse({ subdomain: "my-app", allow: "example.com" }),
  5173,
);
```

## Use the transport runtime

Applications that own their lifecycle can resolve and start clients directly:

```ts
import { resolvePublicPort, resolveTunnelTransport, startTunnelClients } from "@dbx-tools/tunnel";

const clients = await Promise.all(
  startTunnelClients({}, resolveTunnelTransport(), resolvePublicPort(5173)),
);

await Promise.all(clients.map((client) => client.stop()));
```

This low-level API exposes the supplied listener; it does not create an
authentication gate. The caller must own that listener's access policy and stop
the returned supervisors during shutdown. For a protected listener, use the CLI
proxy or the AppKit plugin instead.

Portr accepts one resolved configuration or an array through
`writePortrConfig`, `startPortr`, and `supervisePortr`. Routes in one client
must have distinct subdomains and share their server, SSH endpoint, and token.
A failed public health probe counts toward the supervisor's restart threshold.
The Portr edge's `local-server-not-online` response is accepted because it
means registration survived while the upstream is offline.

## Azure FRP and path routing

FRP uses the existing TLS/WSS control endpoint and HTTP custom domain. The
server can differ from the public host. To expose a local application through
an existing path-based Azure FRP deployment:

```sh
dbx tunnel http 5173 --transport frp --frp-public-domain apps.example.com --frp-path /my-app --allow example.com
```

Existing FRP connection and routing configuration continues to apply.
Non-root FRP paths are stripped before forwarding unless configured
otherwise. The gate's absolute authentication endpoints must remain reachable
through the public routing setup as well as the application's path.

`startFrpTunnel` starts the optional path proxy, private per-client configuration,
and FRP supervisor. It closes partially started resources on failure and removes
its private configuration on stop. The path proxy returns 502 for offline HTTP
upstreams, closes failed WebSocket upgrades, and accepts later requests after
the upstream recovers. Low-level `writeFrpConfig` callers own the returned file.

## Authentication and sessions

[@dbx-tools/auth-gate](../auth-gate) provides Better Auth users, OTP verification,
sessions, rate limiting, and passkeys. Tunnel access adds host authorization,
inbound-header policy, and hosted login pages.

`AuthGateConfigSchema` extends the shared authentication-storage schema.
`resolveAuthGateConfig`, `createGateRuntimes`, and `gateApi` are shared by
standalone and AppKit hosting. Both modes use the same authentication and
authorization behavior.

Standalone mode persists its signing key beside the SQLite authentication
database in a private 0600 file, under a file lock. The same database and cutoff
reuse that key across restarts. `TUNNEL_AUTH_JWT_SECRET` overrides local key
storage. Keep the database directory private and do not store credentials in a
route database or command history.

The default code sender lazily uses the optional [@dbx-tools/email](../email)
SMTP transport. A configured gate fails at startup if that transport cannot
deliver codes. A custom `sendCode` callback can provide another delivery
implementation without installing the email adapter. Transport-only use does
not load that optional adapter; the email package itself includes AppKit
integration.

### Machine access with a named JWT key

Pass a signing key's name rather than its value. Lookup reads an existing
Databricks secret using the shared Databricks authentication lifecycle:

```sh
dbx tunnel http 5173 --subdomain my-app --jwt-secret-name MACHINE_SIGNING_KEY
```

The option resolves through `configUtils` under `TUNNEL_JWT_SECRET_NAME`,
including its default `DBX_TOOLS_` alias. The named key uses
`configUtils.resolveValueAsync` with only the `secret` source, its default
configuration namespace and no capability prefix: `MACHINE_SIGNING_KEY` checks
`dbx_tools_machine_signing_key`, then `machine_signing_key`, within each scope.
An environment variable or local config value with the same name cannot replace
the signing key.

The tunnel supplies its subdomain as `secretScope`, so
`my-app.apps.example.com` reads from the `my-app` Databricks scope. Saved routes
each try their own subdomain's scope while retaining the shared session gate.
If that scope has no readable key, or no public domain is available, lookup uses
`DBX_TOOLS_CONFIG_SECRET_SCOPE` / `CONFIG_SECRET_SCOPE` or, when not configured, the
lowercase dash-tokenized project name. Dots in key names remain literal. Within
that scope, the same configuration key candidates are tried in order. Reads use
`@dbx-tools/auth` with native fetch, supporting configured profiles and deployed
App credentials without a direct CLI requirement.

The key is a UTF-8 string of at least 32 bytes. A caller sends an HS256 JWT in
`Authorization: Bearer <JWT>`. The JWT must have a valid `exp`; `nbf` is enforced
when present. A valid token bypasses the login gate for that request only.
Missing or invalid tokens retain normal passwordless-session authentication.
The JWT does not assert a user identity: its claims cannot inject trusted user
headers or a Databricks access token. Standard header stripping still applies
to HTTP and WebSocket requests. A successfully used bearer token is removed
before forwarding to the application.

Key resolution runs eagerly once per gate startup, after the public domain is
known. The gate retains its verifier or the absence of a key; requests never
look up secrets. Key material is retained only in the verifier closure and is not
written to session-key files, route storage, status output, or logs. If neither
scope has a readable key, JWT bypass is disabled and
normal passwordless-session authentication remains required. Malformed responses
and undersized keys fail startup. Restart the gate after rotating the key. Machine
access cannot be combined with globally insecure tunnel access. The existing
`TUNNEL_AUTH_JWT_SECRET` setting remains the separate Better Auth session key.

## Inbound header policy

Only configured public tunnel hosts are protected by `gateRequest`. Other
hosts, including a Databricks Apps front door, retain their existing access
policy. Do not treat a matching Host alone as proof of a trusted network hop;
use a loopback-bound listener or another explicitly trusted ingress.

On protected traffic, the gate strips unapproved `x-` headers before evaluating
sessions. Valid sessions inject the shared user identity headers, not a
Databricks access token. Authentication cookies are removed before forwarding
to the upstream. Additional allowed header patterns cannot override the
protected credential headers.

The in-app gate protects `/api/*` and explicitly configured path prefixes;
static assets and authentication endpoints remain available. The CLI's
standalone proxy protects the entire upstream. WebSocket upgrade requests use
the same authorization policy.

## Email code subject

Verification email places the code in its subject, preview, HTML body, and
plain-text prompt. Both hosting modes support the email transport's MIME
delivery, branding, and sender policy.

## Runtime modules

- `auth`: gate configuration schemas, resolution, and passwordless runtimes.
- `clients`: shared transport selection and client startup.
- `portr` and `frp`: transport installation, private configuration, and supervision.
- `gate` and `headers`: framework-neutral authorization and Node HTTP adapters.
- `signingKey`: private standalone key persistence and shared cutoff policy.
- `requestContext`: tunnel trace tags for integration with host request tracing.
- `vite`: allowed hosts derived from the gate configuration.

Browser-safe contracts live in [@dbx-tools/shared-auth](../../shared/auth).
React authentication controls live in [@dbx-tools/ui](../../ui/appkit).
