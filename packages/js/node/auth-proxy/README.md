# @dbx-tools/auth-proxy

Send requests to Databricks workspaces, Serving Endpoints, and Databricks Apps without wiring credentials into each client. The proxy works out the workspace from the URL, picks the matching Databricks CLI profile, and adds `authorization` and `x-databricks-workspace-id` when the request does not already carry them.

Use it as a library `fetch`, as a request handler inside your own server, or as a local proxy through `dbx auth-proxy`.

## Point any client at a workspace

Start the proxy with no upstream. Every request names its Databricks host as the first path segment:

```sh
dbx auth-proxy --listen 127.0.0.1:3333
```

```sh
curl http://127.0.0.1:3333/dbc-1a2b3c4d-5e6f.cloud.databricks.com/api/2.0/clusters/list
```

OpenAI-compatible SDKs take the same address as a base URL:

```ts
import OpenAI from "openai";

const client = new OpenAI({
  apiKey: "unused",
  baseURL: "http://127.0.0.1:3333/dbc-1a2b3c4d-5e6f.cloud.databricks.com/serving-endpoints",
});
```

Databricks Apps work the same way. The workspace id in the app host selects the profile:

```sh
curl http://127.0.0.1:3333/ai-transformation-queue-7474644928866155.aws.databricksapps.com/api/whoami
```

When an app answers with its browser sign-in redirect, its credential was rejected. The proxy refreshes the token once and, if the app still redirects, returns `403` with an `app_credential_rejected` JSON error that names the app and profile. The usual causes are a missing `CAN USE` permission on the app or a token without the scopes the app requires.

Any other redirect to the same host, or to another Databricks host, comes back as a proxy path, so clients that follow redirects stay inside the proxy. Redirects to an identity provider are left unchanged and never receive credentials.

## Use it from code

```ts
import { createAuthFetch } from "@dbx-tools/auth-proxy";

const databricksFetch = createAuthFetch();
const response = await databricksFetch(
  "https://adb-2548836972759138.18.azuredatabricks.net/api/2.0/jobs/list",
);
```

With a static upstream, relative URLs resolve against it:

```ts
const appFetch = createAuthFetch({
  upstream: "https://ai-transformation-queue-7474644928866155.aws.databricksapps.com",
  profile: "FEVM-AI-TRANSFORMATION",
});
await appFetch("/api/whoami");
```

To serve the proxy from your own `Bun.serve` or AppKit route, mount the handler:

```ts
import { createAuthProxyHandler } from "@dbx-tools/auth-proxy";

const handler = createAuthProxyHandler({ pathHost: true });
Bun.serve({
  port: 3333,
  fetch: (request, server) =>
    handler(request, { remoteAddress: server.requestIP(request)?.address }),
});
```

## Split a local UI from a live backend

Route rules run in order. A rule either sends matching requests to a credentialed upstream or sends them to a fallback that receives no credentials. Put the rules in a JSON file:

```json
{
  "listen": "127.0.0.1:8765",
  "profile": "FEVM-AI-TRANSFORMATION",
  "verify": true,
  "routes": [
    {
      "match": { "pathPrefix": ["/api/", "/files/"] },
      "upstream": "https://ai-transformation-queue-7474644928866155.aws.databricksapps.com",
      "policy": "replace",
      "strip": ["identity"],
      "verifyPath": "/api/whoami"
    },
    { "fallback": "http://127.0.0.1:8766" }
  ]
}
```

```sh
dbx auth-proxy --config proxy.json
```

`--verify` calls each static upstream once at startup and exits with the upstream, profile, and HTTP status if the credential is rejected. Databricks Apps accept OAuth credentials from U2M or M2M profiles; a rejected app credential usually means the profile uses a personal access token or lacks app permission.

Flags and environment variables override values from the file.

## How a profile is chosen

1. `--profile` (or `AUTH_PROXY_PROFILE`) or a route's `profile`.
2. A `hosts` entry that pins a profile.
3. A profile whose host is exactly the upstream origin.
4. A profile whose workspace id matches the id in the upstream host: Azure `adb-<id>`, GCP `<id>.<n>.gcp.databricks.com`, and app hosts `<app>-<id>.<cloud>.databricksapps.com`.

5. `--fallback-profile`, which defaults to `DATABRICKS_CONFIG_PROFILE` from the environment or `.env`. It also breaks a tie when it is one of the tied profiles.

When nothing matches and no fallback is set, or two profiles tie and the fallback is not one of them, the request fails with 502 and the candidate profile names.

Declare hosts that cannot be recognized by name, such as private-link names or custom app domains, in `hosts`:

```json
{ "hosts": [{ "host": "dbx.internal.example.com", "kind": "workspace", "profile": "prod" }] }
```

## Credential policy

- `preserve` (default) adds credentials only when the request has no `authorization`. A caller-supplied token is forwarded unchanged, and no profile credential is minted.
- `replace` always overwrites `authorization` and the workspace-id header.
- `strip` removes named request headers before credentials are applied. `identity` expands to `authorization`, `cookie`, `x-databricks-workspace-id`, and the `x-forwarded-*` identity headers.

Use `replace` with `strip: ["identity"]` for clients you do not control.

## Security model

- The proxy listens on `127.0.0.1` by default. A non-loopback listener requires a bearer token (`--bearer-token-file` or `AUTH_PROXY_BEARER_TOKEN`). The token is removed before forwarding.
- Credentials go only to hosts recognized as Databricks or declared in `routes` or `hosts`. Everything else gets 404 or the no-credentials fallback.
- Cross-origin redirects never carry injected credentials.
- Tokens are never logged.

## Limits

- HTTPS forward proxying through `HTTPS_PROXY` and `CONNECT` is not supported, because headers cannot be added to an encrypted tunnel without decrypting it.
- The proxy targets API clients, SDKs, and agents. Browser use of Databricks Apps through the proxy is not supported: cookies, HTML, and the Apps browser sign-in are not rewritten.
- The listener speaks HTTP/1.1. WebSocket upgrades are relayed under the same routing and credential policy.
- A request whose body is streamed is sent once. If its injected credential is rejected with 401, the 401 is returned instead of retried.
- `--login` is off by default, so a background service never waits on an interactive login. Run `dbx auth login --profile <name>` first.
