# @dbx-tools/auth

Resolve Databricks profiles and produce tokens or authentication headers from
Node.js and Bun. The package selects personal access token (PAT), machine-to-machine
(M2M), CLI user-to-machine (U2M), Databricks App service-principal, or App
on-behalf-of-user (OBO) authentication and coordinates token acquisition in
process memory.

## Quick start

```ts
import { client } from "@dbx-tools/auth";

const auth = await client.createAuthClient();
const headers = await auth.headers();
await fetch(`${auth.host}/api/2.0/clusters/list`, { headers });
```

With no options, `createAuthClient()` resolves the standard `DATABRICKS_*`
environment values and configured default profile together. Explicit options
override those default sources.

## Authentication paths

- Standard `.databrickscfg` parsing and default-profile selection.
- Secret-free configured profile enumeration.
- CLI-backed U2M token and login commands.
- Direct PAT, M2M, App service-principal, and request-scoped App OBO tokens.
- Automatic Python SDK runtime authentication for empty binding options.
- Check-lock-recheck token acquisition and explicit token refresh.
- Authentication headers with the resolved workspace ID when available.
- No JavaScript SDK, generic HTTP client, executable installer, or persistent
  token cache.

CLI-backed U2M requires an available `databricks` executable or an explicit
`DATABRICKS_CLI_PATH`. The Databricks CLI remains responsible for its own login
and credential persistence.

## Client API

```ts
import { client, profile } from "@dbx-tools/auth";

const auth = await client.createAuthClient();
const token = await auth.token();
const headers = await auth.headers();
const host = auth.host;
const profiles = profile.listProfiles();
```

`headers()` returns the authorization header and
`x-databricks-workspace-id` when the selected profile has a workspace ID. Pass
`{ login: false }` to token or authentication acquisition to disable
interactive login. Pass `{ refresh: true }` to bypass a reusable cached token.

When this package runs through a generated Python binding in a Databricks
notebook or Job, `createAuthClient()` with no profile or credential options uses
the Python SDK's default `WorkspaceClient`. Explicit options continue through
the normal profile, PAT, M2M, CLI, or App paths.

Browser and UI code should import auth-type values, target values, profile
summaries, profile selections, and client-configuration schemas from
`@dbx-tools/shared-auth`.

## Use the credentials in a client

Use the returned `AuthClient` directly:

```ts
const auth = await client.createAuthClient({ profile: "DEFAULT" });
const headers = await auth.headers();
```

Use the headers in an HTTP request, or inject the token and host into an AppKit
or Databricks SDK workspace client.

This package authenticates outbound Databricks calls. It doesn't protect an
HTTP route or public tunnel. Use [@dbx-tools/tunnel](../tunnel) with its
passwordless gate when application visitors need access control.

## Send authenticated requests

`@dbx-tools/auth/fetch` applies credentials to requests. `fetchWorkspace` sends
one request with a known client and refreshes a rejected credential once:

```ts
import { fetchWorkspace } from "@dbx-tools/auth/fetch";

const response = await fetchWorkspace(auth, "/api/2.0/clusters/list");
```

`createDatabricksFetch` returns a `fetch` that works out the workspace from the
URL, picks the matching profile, and adds `authorization` and
`x-databricks-workspace-id` when the request does not already carry them:

```ts
import { createDatabricksFetch } from "@dbx-tools/auth/fetch";

const databricksFetch = createDatabricksFetch();
await databricksFetch("https://adb-2548836972759138.18.azuredatabricks.net/api/2.0/jobs/list");
await databricksFetch(
  "https://ai-transformation-queue-7474644928866155.aws.databricksapps.com/api/whoami",
);
```

With a static upstream, relative URLs resolve against it:

```ts
const appFetch = createDatabricksFetch({
  upstream: "https://ai-transformation-queue-7474644928866155.aws.databricksapps.com",
  profile: "FEVM-AI-TRANSFORMATION",
});
await appFetch("/api/whoami");
```

To serve the same behavior from your own `Bun.serve` or AppKit route, mount the
handler. Clients then address any Databricks host as the first path segment,
such as `http://127.0.0.1:3333/<databricks-host>/<path>`:

```ts
import { createDatabricksFetchHandler } from "@dbx-tools/auth/fetch";

const handler = createDatabricksFetchHandler({ pathHost: true });
Bun.serve({
  port: 3333,
  fetch: (request, server) =>
    handler(request, { remoteAddress: server.requestIP(request)?.address }),
});
```

For a ready-made local proxy, use `dbx auth-proxy` from
[@dbx-tools/cli](../../cli/dbx-tools). It runs `startAuthProxyServer` from
`@dbx-tools/auth/server`, which also relays WebSocket upgrades. That entry point
needs the optional peers `http-proxy-3` and `better-call`; install them only
when you import it.

### How a profile is chosen

1. An explicit `profile` (CLI `--profile` or `AUTH_PROXY_PROFILE`), or a route's `profile`.
2. A `hosts` entry that pins a profile.
3. A profile whose host is exactly the upstream origin.
4. A profile whose workspace id matches the id in the upstream host: Azure
   `adb-<id>`, GCP `<id>.<n>.gcp.databricks.com`, and app hosts
   `<app>-<id>.<cloud>.databricksapps.com`.
5. `fallbackProfile`, which the CLI fills from `DATABRICKS_CONFIG_PROFILE` in
   the environment or `.env`. It also breaks a tie when it is one of the tied
   profiles.

When nothing matches and no fallback is set, or two profiles tie and the
fallback is not one of them, the request fails with 502 and the candidate
profile names. Declare hosts that cannot be recognized by name, such as
private-link names or custom app domains, in `hosts`:

```json
{ "hosts": [{ "host": "dbx.internal.example.com", "kind": "workspace", "profile": "prod" }] }
```

### Credential policy

- `preserve` (default) adds credentials only when the request has no
  `authorization`. A caller-supplied token is forwarded unchanged.
- `replace` always overwrites `authorization` and the workspace-id header.
- `strip` removes named request headers first. `identity` expands to
  `authorization`, `cookie`, `x-databricks-workspace-id`, and the
  `x-forwarded-*` identity headers.

A rejected injected credential is refreshed once. Concurrent rejections for one
profile share a single refresh. When a Databricks App redirects to browser
sign-in, the request is retried once with a refreshed token and then answered
with `403` and an `app_credential_rejected` JSON error naming the app and
profile; the usual causes are a missing `CAN USE` permission or a token without
the scopes the app requires.

### Security and limits

- Credentials go only to hosts recognized as Databricks or declared in `routes`
  or `hosts`, and never across a cross-origin redirect.
- The proxy server listens on `127.0.0.1` by default. A non-loopback listener
  requires a bearer token, which is removed before forwarding.
- HTTPS forward proxying through `HTTPS_PROXY` and `CONNECT` is not supported.
- Browser use of Databricks Apps through the proxy is not supported: cookies,
  HTML, and the Apps browser sign-in are not rewritten.
- A streamed request body is sent once and is not retried after a 401.

## Public modules

- `client` exports `createAuthClient`, `AuthClient`, access-token results, and
  token lifecycle operations.
- `config` exports secret-bearing profile options, lifecycle timing, and canonical
  header names.
- `profile` exports profile resolution and listing operations.
- `@dbx-tools/auth/fetch` exports `fetchWorkspace`, `createDatabricksFetch`,
  `createDatabricksFetchHandler`, upstream classification, profile matching,
  and the shared options schema.
- `@dbx-tools/auth/server` exports `startAuthProxyServer`.

Provider, lock, and token-storage internals are not part of the public API.

## Debug logging

Set `LOG_LEVEL=debug` to trace profile selection, provider choice, credential
locks, cache reuse, token refresh, login fallback, upstream classification,
routing decisions, and redirect handling. Logs never include access
tokens, refresh tokens, client secrets, authorization values, raw request
headers, or request bodies.
