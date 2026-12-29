# @dbx-tools/auth-fetch

Add Databricks credentials to requests for workspaces, Serving Endpoints, and
Databricks Apps. The package works out the workspace from the URL, picks the
matching profile through [@dbx-tools/auth](../auth), and adds `authorization` and
`x-databricks-workspace-id` when the request does not already carry them. Use it
as a `fetch`, as a request handler inside your own server, or as a local reverse
proxy.

## Send authenticated requests

`@dbx-tools/auth-fetch` applies credentials to requests. `fetchWorkspace` sends
one request with a known client and refreshes a rejected credential once:

```ts
import { fetchWorkspace } from "@dbx-tools/auth-fetch";

const response = await fetchWorkspace(auth, "/api/2.0/clusters/list");
```

`createDatabricksFetch` returns a `fetch` that works out the workspace from the
URL, picks the matching profile, and adds `authorization` and
`x-databricks-workspace-id` when the request does not already carry them:

```ts
import { createDatabricksFetch } from "@dbx-tools/auth-fetch";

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
import { createDatabricksFetchHandler } from "@dbx-tools/auth-fetch";

const handler = createDatabricksFetchHandler({ pathHost: true });
Bun.serve({
  port: 3333,
  fetch: (request, server) =>
    handler(request, { remoteAddress: server.requestIP(request)?.address }),
});
```

For a ready-made local proxy, use `dbx auth-proxy` from
[@dbx-tools/cli](../../cli/dbx-tools). It runs `startAuthProxyServer` from
`@dbx-tools/auth-fetch/server`, which also relays WebSocket upgrades.

## How a profile is chosen

1. An explicit `profile` (CLI `--profile` or `AUTH_PROXY_PROFILE`), or a route's `profile`.
2. A `hosts` entry that pins a profile.
3. A profile whose host is exactly the upstream origin.
4. A profile whose workspace id matches the id in the upstream host: Azure
   `adb-<id>`, GCP `<id>.<n>.gcp.databricks.com`, and app hosts
   `<app>-<id>.<cloud>.databricksapps.com`.
5. `fallbackProfile`, which the CLI fills from `DATABRICKS_CONFIG_PROFILE` in
   the environment or `.env`. It also breaks a tie when it is one of the tied
   profiles, without applying auth-type preference to that explicit choice.

When multiple profiles match an origin or workspace id and no explicit choice
breaks the tie, the proxy uses `@dbx-tools/auth`'s ambient preference: CLI user
authentication, then OAuth M2M, then PAT. `preferAuthType` overrides that order.
It does not choose arbitrarily among multiple profiles of the winning auth type.

When nothing matches and no fallback is set, or a tie remains unresolved, the
request fails with 502 and the candidate profile names. Declare hosts that
cannot be recognized by name, such as
private-link names or custom app domains, in `hosts`:

```json
{ "hosts": [{ "host": "dbx.internal.example.com", "kind": "workspace", "profile": "prod" }] }
```

## Credential policy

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

## Security and limits

- Credentials go only to hosts recognized as Databricks or declared in `routes`
  or `hosts`, and never across a cross-origin redirect.
- The proxy server listens on `127.0.0.1` by default. A non-loopback listener
  requires a bearer token, which is removed before forwarding.
- HTTPS forward proxying through `HTTPS_PROXY` and `CONNECT` is not supported.
- Browser use of Databricks Apps through the proxy is not supported: cookies,
  HTML, and the Apps browser sign-in are not rewritten.
- A streamed request body is sent once and is not retried after a 401.

## Public modules

- The root entry point exports `fetchWorkspace`, `createDatabricksFetch`,
  `createDatabricksFetchHandler`, upstream classification, profile matching,
  and the shared options schema.
- `@dbx-tools/auth-fetch/server` exports `startAuthProxyServer`, and
  `resolveAuthProxyOptions` and `runAuthProxy`, which `dbx auth-proxy` uses to
  layer a JSON config file under explicit values and serve until stopped.

## Persistent listener tokens

Use `loadOrCreateBearerTokenFile(path)` to load an existing nonempty bearer
token or initialize a missing/empty file. Initialization uses a shared lock,
rechecks the file under the lock, and publishes through an atomic staged
rename. Tokens contain 32 random bytes encoded as base64url. Token files are
repaired to mode `0600`; newly created parent directories use mode `0700`.

Creation and update notices go to stderr without token contents. Pass
`{ includePathInNotice: false }` as the second argument when startup logs must
not disclose the file path. File errors propagate to the caller; sanitize them
before exposing them through an application boundary.

`createBearerToken()` generates a token without filesystem access.
`listenerAccess({ allowLoopback: false, bearerToken })` requires a matching
bearer token even on loopback.

## Debug logging

Set `LOG_LEVEL=debug` to trace upstream classification, profile selection,
routing decisions, credential refresh, and redirect handling. Logs never include
access tokens, authorization values, raw request headers, or request bodies.
