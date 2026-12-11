---
id: doc-139
title: 2026-12-04-add-auth-proxy - design
type: other
created_date: '2026-12-11T22:44:44Z'
updated_date: '2026-12-11T22:58:38Z'
---
> Imported supporting material for [TASK-9](../../../../tasks/task-9%20-%202026-12-04-add-auth-proxy.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See proposal.md (Why). Current owners that this design builds on:

- `@dbx-tools/auth` (`packages/js/node/auth`):
  - `createAuthClient(options)` returns an `AuthClient` that has `headers()`, `token({ refresh, login })`, `host`, `workspaceId`, and `profile`.
  - `listProfiles()` returns secret-free summaries (name, host, accountId, workspaceId, authType).
  - Header constants: `DEFAULT_ACCESS_TOKEN_HEADER = "authorization"` and `WORKSPACE_ID_HEADER = "x-databricks-workspace-id"` (`src/config.ts`).
  - Each `createAuthClient` call creates its own `MemoryCredentialStore`, so callers must cache clients per profile to share one token lifecycle.
  - The package has no host-to-profile lookup and no org-id concept.
- `@dbx-tools/databricks` `fetchWorkspace` (`src/fetch/workspace.ts`) already does authenticated fetch with one 401 refresh. It always deletes the caller's `authorization` and `x-databricks-workspace-id` before it authenticates, so it cannot preserve caller-supplied credentials today.
- `http-proxy-3` is already the reverse-proxy dependency for `cli/dbx-tools/src/tunnel/proxy.ts`, `node/tunnel/src/path-proxy.ts`, and `node/appkit-lakebox/src/routes.ts`. Each of those strips identity headers at a trust boundary.
- The model gateway (`packages/js/node/appkit-model-gateway`):
  - `transport.ts` `fetchDatabricks` calls `fetchWorkspace` after buffering JSON.
  - `profile-fallback.ts` `ProfileFallback.createFetch` rebases `pathname + search` onto the next profile's workspace and replays the request on 429.
  - The gateway has no raw passthrough route.
- `@dbx-tools/lakebox` REST already authenticates through a `LakeboxAuth.authenticate(headers)` seam plus `X-Databricks-Workspace-Id`. Its data plane runs over SSH, using OpenSSH `-D` SOCKS or ssh2 `forwardOut`. The service schema in `shared/lakebox/src/schemas.ts` rejects Databricks credentials in Lakebox service environments.
- Bun 1.4.5:
  - `Bun.serve` supports experimental HTTP/2 and HTTP/3 over TLS.
  - Bun `fetch` honors `HTTP(S)_PROXY` and a `proxy` option, but proxy headers reach only the proxy.
  - CONNECT and absolute-form handling in `Bun.serve` are undocumented, and `Request.duplex` is listed as missing.

A motivating example is the AITR dev proxy in `lakespan/vendor/aitr-source/proxy.ts`. It sends path-prefix routes to a live Databricks App, strips client identity headers, verifies `/api/whoami` at startup, proxies WebSockets, and sends everything else to a local process. It is one consumer shape among several, not the template.

## Goals / Non-Goals

**Goals:**

- One decision function, `(request, config) -> { target, profile?, headerPlan } | reject`, shared by every surface.
- Pure host parsing that runs no network I/O and has table-driven tests for every host form.
- Model-gateway forwarding (URL rebasing plus auth) that delegates to this package with no change to gateway wire behavior.
- A consumer can replace a 190-line bespoke dev proxy with a route config of about 15 lines.

**Non-Goals:**

- Browser access to Databricks Apps through the proxy. The proxy does not rewrite cookies, HTML, client-side root paths, or the Apps browser OAuth flow. Clients are API callers, SDKs, agents, and tools, so the design does not optimize for browsers.
- HTTPS forward-proxy header injection through `CONNECT`. This would need TLS interception with a generated local CA trusted by every client. It is recorded as a possible opt-in follow-up (`--mitm`) and not designed here.
- HTTP/2 and HTTP/3 listeners. Bun's support is experimental and requires TLS. Local clients speak HTTP/1.1 to loopback, and upstream fetch protocol is the runtime's choice. A TLS listener option can be added later without spec changes, except that WebSockets are unavailable over Bun HTTP/2.
- Running inside a Lakebox. Lakebox service policy forbids Databricks credentials in service environments, and the Lakebox transport is SSH, not HTTP. Lakebox REST can later accept an auth-proxy-backed `LakeboxAuth`. That is adoption work, not part of this change.
- Model selection, protocol translation, or body rewriting.
- Inbound user authentication beyond the listener bearer token. `@dbx-tools/auth-gate` and the tunnel own that.

## Decisions

### 1. Package placement and dependencies

The new package is `packages/js/node/auth-proxy` (`@dbx-tools/auth-proxy`). It depends on `@dbx-tools/auth`, `@dbx-tools/databricks`, `@dbx-tools/shared-core`, `http-proxy-3`, and `zod`.

- **Alternative: add this to `@dbx-tools/auth`.** Rejected. Auth owns credentials and stays free of transport and server dependencies.
- **Alternative: add this to `@dbx-tools/databricks`.** Rejected. That package is an SDK helper, and the proxy brings a server, routing, and CLI configuration.

The package owns only the parts that have no owner today: upstream classification, profile matching, header policy composition, route configuration, and the server.

### 2. Host classification lives in `@dbx-tools/shared-core`

The repository has no single owner for Databricks host parsing today:

- `auth-gate/src/auth.ts` `hasTrustedRequestOrigin` checks `hostname.endsWith(".databricksapps.com")`.
- `auth/src/_profile-config.ts` `inferTarget` recognizes only `accounts.cloud.databricks.com`, so an Azure or GCP account host is inferred as a workspace.
- `lakebox/src/session.ts` matches a `.service-direct.cloud.databricks.com` suffix.
- `databricks/src/cloud.ts` `resolveCloudLocation` finds the cloud through DNS and IP-range feeds.
- `databricks/src/workspace-client.ts` `getWorkspaceId` falls back to matching any 10 to 20 digit run in the host (`/\d{10,20}/`). That can pick digits out of a private-link or custom name, and it carries no cloud information.
- `databricks-zerobus/src/zerobus.ts` chooses the endpoint domain with a local ternary (Azure gives `azuredatabricks.net`, anything else gives `cloud.databricks.com`) after a DNS-based cloud lookup, even when the host already names the cloud.

Pure parsing is browser-safe, dependency-light, and needed by UI, auth, and server packages alike. It therefore goes into `@dbx-tools/shared-core` as a new `databricks-address.ts` module, next to `net.ts` (`urlBuilder`, `isLoopbackHost`), and reuses its `UrlLike` input and the existing `CloudProvider` enum from `options.ts`. Zod is already a shared-core dependency. The module exports:

- `DatabricksAddressSchema` (Zod, because descriptors appear in logs, configuration, and CLI JSON output): a discriminated union on `kind` (`workspace | account | app`). Fields: `origin`, `cloud`, `tier` (`prod | staging | dev`), `workspaceId?`, `appName?`, `shard?`.
- `parseDatabricksAddress(input: UrlLike): DatabricksAddress | undefined`, which returns `undefined` for non-Databricks hosts and for plain HTTP.
- `isDatabricksAppAddress(input)`, a narrow predicate that auth-gate adopts.
- `WorkspaceObjectKindSchema`, `WorkspaceObjectSchema`, and `workspaceObjectUrl(target, object)` (see 2b).
- `databricksDomain(cloud)`, the per-cloud workspace domain table that Zerobus endpoint construction reads instead of its local ternary.

`getWorkspaceId` keeps reading the SDK config first and replaces its digit-run fallback with `parseDatabricksAddress(host)?.workspaceId`.

`@dbx-tools/auth-proxy` adds only the `external` and override layer on top (`classifyUpstream(url, hosts)`).

- **Alternative: put the parser in `@dbx-tools/auth-proxy`.** Rejected. auth-gate and auth would then either depend on a server package or keep their own checks, which is the ownership overlap the reuse policy forbids.
- **Alternative: put it in `@dbx-tools/databricks`.** Rejected. That package is Node-only (`node:dns`, `node:fs`), and browser clients such as auth-gate origin checks and UI link handling need the same rule.

`resolveCloudLocation` remains the DNS-backed fallback for private-link and custom hosts. Zerobus still calls it for the region, which a host cannot reveal, but takes the provider from the parser when the host classifies. The Lakebox service-direct suffix is an SSH gateway host, not an HTTP upstream, and stays in Lakebox.

Built-in patterns, confirmed against hosts shared in internal Slack (December 2026):

| Pattern                                                                                        | Kind      | Cloud     | Workspace id    | Example                                                      |
| ---------------------------------------------------------------------------------------------- | --------- | --------- | --------------- | ------------------------------------------------------------ |
| `<name>.cloud.databricks.com` (not `accounts.`)                                                | workspace | AWS       | not encoded     | `dbc-1a2b3c4d-5e6f.cloud.databricks.com`                     |
| `adb-<id>.<n>.azuredatabricks.net`                                                             | workspace | Azure     | `<id>`          | `adb-2548836972759138.18.azuredatabricks.net`                |
| `<id>.<n>.gcp.databricks.com`                                                                  | workspace | GCP       | `<id>`          | `8259550397534943.3.gcp.databricks.com`                      |
| `accounts.cloud.databricks.com`, `accounts.azuredatabricks.net`, `accounts.gcp.databricks.com` | account   | by domain | none            |                                                              |
| `<app>-<id>.aws.databricksapps.com`                                                            | app       | AWS       | trailing digits | `lens-iq-7474652124440999.aws.databricksapps.com`            |
| `<app>-<id>.<shard>.azure.databricksapps.com` (shards 0 through 19 observed)                   | app       | Azure     | trailing digits | `gtm-analytics-2548836972759138.18.azure.databricksapps.com` |
| `<app>-<id>.gcp.databricksapps.com`                                                            | app       | GCP       | trailing digits | `cod-coach-8259564384396493.gcp.databricksapps.com`          |
| `<app>-<id>.<tier>.<cloud>.databricksapps.com` (`staging`, `dev`)                              | app       | by label  | trailing digits | `murmur-6051921418418893.staging.aws.databricksapps.com`     |

The parser takes the final `-<digits>` group of the first label as the workspace id, because app names contain hyphens (`lw-oncall-factory-app-2548836972759138`). The Azure app shard and the Azure workspace shard match (`.18.` in both observed pairs). The parser records the shard but does not derive a workspace host from it.

A workspace URL whose path starts with `/apps/<name>` also reports `appName`. The Databricks One "Suggested assets" links take this form, and a matcher can use it to find the corresponding app.

Apps custom domains exist but cannot be inferred from the host, and DNS used for private connectivity (PSC) can point Databricks names at private IPs without changing them. Configured `hosts[]` entries in auth-proxy cover both cases and take precedence over the table.

### 2b. Workspace object links

The same module owns the reverse direction: `workspaceObjectUrl(target, object)`, where `target` is a `DatabricksAddress` or a `UrlLike` host, and `object` is `{ kind, id }`. It returns a URL string or `undefined`. `WorkspaceObjectKindSchema` (Zod enum) and one internal path table define each kind once. `parseDatabricksAddress` reads that table backwards to fill `address.object`, which is what makes the `/apps/<name>` console scenario and the round-trip scenario hold.

The table starts from the set the lakespan link resolver already uses in production, so the shapes match what customers open today:

| Kind                   | Path                                                                   |
| ---------------------- | ---------------------------------------------------------------------- |
| job                    | `/jobs/<id>`                                                           |
| pipeline               | `/pipelines/<id>`                                                      |
| warehouse              | `/sql/warehouses/<id>`                                                 |
| cluster                | `/compute/clusters/<id>`                                               |
| dashboard              | `/sql/dashboardsv3/<id>`                                               |
| genie-space            | `/genie/rooms/<id>`                                                    |
| query                  | `/sql/editor/<id>`                                                     |
| alert                  | `/sql/alerts/<id>`                                                     |
| experiment             | `/ml/experiments/<id>`                                                 |
| vector-search-endpoint | `/search/endpoints/<id>`                                               |
| instance-pool          | `/compute/pools/<id>`                                                  |
| cluster-policy         | `/compute/policies/<id>`                                               |
| serving-endpoint       | `/ml/endpoints/<name>`                                                 |
| app                    | `/apps-v2/app/<name>/overview` (also parses the legacy `/apps/<name>`) |
| notebook               | `/#notebook/<id>` (build only, because the id lives in the fragment)   |
| catalog object         | `/explore/data/<a>/<b>/<c>` for one to three dotted segments           |

- **`?o=`.** The builder appends `?o=<workspaceId>` only when the address carries a workspace id. The parser reads `o` as the workspace id when the host does not encode one. Workspace console URLs carry `o`, so an AWS link built from a parsed console URL keeps working, and hosts without a known id never get a guessed one.
- **Callers in this change.** `appkit-mastra` `mlflowExperimentViewerUrl` and `resolveMlflowExperimentManagerUrl` replace their `/ml/experiments/` literals with `workspaceObjectUrl(host, { kind: "experiment", id })`. `ui-mastra` `mlflowTraceUrl` keeps deriving the trace view from the experiment URL it receives, so it holds no path literal of its own.
- **Not in the table.** Serving-endpoint invocation paths (`/serving-endpoints/<name>/invocations`) are REST API routes, not UI links, and stay with the model gateway.

### 2c. How auth-proxy uses the address

- **Routing and matching.** `classifyUpstream` is `parseDatabricksAddress` plus `hosts[]` overrides. Profile matching reads `address.origin` and `address.workspaceId`.
- **Path-host recognition.** It calls `parseDatabricksAddress` on the first segment.
- **Redirect rewriting.** It classifies the `Location` target to decide between keeping the redirect in the proxy and passing it through.
- **Startup output.** The CLI prints each static upstream as its address (kind, cloud, workspace id). For an app it also prints the `workspaceObjectUrl` overview link, which is where to check app permissions when verification fails.

### 2a. Profile matching

`profile-match.ts` loads `listProfiles()` once per process and again after a refresh. It applies the precedence order in the spec: static profile, explicit rule, exact origin, workspace id. Ties at one level are reported as errors. A workspace host whose id is not encoded matches by origin only.

- **Alternative: call SCIM `Me` to learn org ids at request time.** Rejected for the default path, because it adds latency and network I/O. It remains available as a startup verification step.

### 3. Header policy, owned in `fetchWorkspace`

`fetchWorkspace` gains a `headerPolicy` option with the values `"replace"` (the current default, so existing callers keep their behavior) or `"preserve"`. It also gains a `strip?: readonly string[]` list.

- Under `preserve`, the function reads `authorization` before it deletes anything. If `authorization` is present, it skips authentication and disables the 401 retry.
- The workspace-id header is added only when it is absent.

The auth-proxy fetch calls `fetchWorkspace` with a cached `AuthClient` per profile. This keeps "mint, inject, retry once" in a single owner instead of a parallel implementation.

- **Alternative: inject headers in auth-proxy and call plain `fetch`.** Rejected. It would duplicate `fetchWorkspace`'s retry and refresh logic, which is an ownership overlap.

The strip presets (`identity`) live in auth-proxy. The tunnel's `PROTECTED_HEADERS` rule protects inbound traffic, while these presets clean outbound traffic. The two rules serve different trust purposes and are kept separate on purpose.

### 4. One decision core and three surfaces

`decide(request, config)` returns `{ target: URL, profile?: string, policy, strip }` or a typed rejection. The three surfaces all call it:

- **`createAuthFetch(config)`:** `typeof fetch`. Accepts absolute Databricks URLs, or relative URLs when a static upstream is set. It follows redirects manually so that injected credentials can be dropped on a cross-origin hop. This is the library entry point for SDKs and the model gateway.
- **`createAuthProxyHandler(config)`:** `(Request) => Promise<Response>`. A WinterCG-style handler for `Bun.serve`, AppKit routes, or tests. It streams bodies through `fetchWorkspace` and uses `duplex: "half"` only when the runtime supports it. A streamed body is marked non-replayable, which disables the 401 retry.
- **`startAuthProxyServer(config)`:** a `node:http` server driven by `http-proxy-3`. It handles `web` and `upgrade`, so WebSockets work. Before `proxy.web` or `proxy.ws` runs, it mints headers through the same cached `AuthClient` that `fetchWorkspace` uses. `http-proxy-3` was chosen for the CLI server because it already handles WebSocket upgrades, `changeOrigin`, `autoRewrite` of redirects, and backpressure in three places in this repository.
  - **Alternative: `Bun.serve` plus fetch for everything.** Rejected for the CLI. Proxying WebSockets would then need a hand-written frame relay.

For 401 retry, the server surface depends on `fetchWorkspace` refreshing the token on the next request rather than replaying the current one. The handler and fetch surfaces retry inline when the body is replayable.

### 5. Routing configuration

`AuthProxyConfigSchema` (Zod) has these fields:

- `listen`: `{ host, port, bearerTokenFile? }`
- `profile?`: a static profile
- `upstream?`: a static upstream
- `routes[]`: `{ match: { pathPrefix?, host? }, upstream | fallback, profile?, policy?, strip?, stripPrefix?, verifyPath?, headers? }`, where `headers` holds extra static headers injected under the same policy as the credential (for example a future `X-Databricks-Org-Id`)
- `pathHost?`: boolean, defaulting on when no static upstream or routes are set
- `subdomain`: boolean, default false
- `policy`, `strip`, `allowLoopback`, `configFile`: defaults for every route
- `hosts[]`: upstream overrides
- `verify`: boolean
- `login`: boolean

Rules are evaluated in order, and the first match wins. Without any routes, a static `upstream` acts as a single catch-all route. Dynamic routing runs after rules, and every target it produces must pass `classifyUpstream` or match a `hosts[]` override (the allowlist). Subdomain mode (`<upstream-host>.localhost[:port]`, off by default) exists only for clients that accept a host but not a base path. `*.localhost` resolves to loopback without DNS setup.

**Path-host mode.** This is the most transparent option for SDKs, because almost every HTTP client accepts a base URL with a path. For example:

- OpenAI-compatible clients: `base_url=http://127.0.0.1:3333/<host>/serving-endpoints`
- curl: `curl http://127.0.0.1:3333/<host>/api/2.0/clusters/list`

Behavior details:

- **Recognizing a host.** The first segment counts as a host only when `parseDatabricksAddress("https://" + segment)` succeeds or `hosts[]` declares it. Ordinary paths like `/static/app.js` never look like hosts, so they fall through to the fallback without credentials.
- **Rewriting the request.** The segment is removed, and the rest of the path and query are forwarded byte for byte.
- **Rewriting `Location`.** `http-proxy-3` `autoRewrite` replaces only the host and port, so the server surface adds its own rewrite in the `proxyRes` event. A same-origin target becomes `/<host>/<path>`. A target on another recognized Databricks host becomes `/<thatHost>/<path>`, which keeps workspace-to-app hops inside the proxy. A foreign target, such as an identity provider, is left unchanged.
- **Shared rewrite function.** The handler surface uses the same rewrite function, so the parity test covers it.
- **Scope.** Path-host mode targets API clients and SDKs. Browser use of apps is not a goal: in-app absolute paths, cookies, and the Apps OAuth flow in the browser are not rewritten. Some apps may work, but nothing depends on it.
- **Defaults.** Path-host is the CLI default when no static upstream and no routes are configured, so `dbx auth-proxy --port 3333` alone serves every configured profile.

Example, the AITR shape:

```json
{
  "listen": { "port": 8765 },
  "profile": "FEVM-AI-TRANSFORMATION",
  "routes": [
    {
      "match": { "pathPrefix": ["/api/", "/decks/", "/files/", "/kits/", "/logos/", "/tools/"] },
      "upstream": "https://ai-transformation-queue-7474644928866155.aws.databricksapps.com",
      "policy": "replace",
      "strip": "identity"
    },
    { "match": {}, "fallback": "http://127.0.0.1:8766" }
  ],
  "verify": true
}
```

Spawning the local child process, the `python3 app.py` step in AITR, stays the consumer's responsibility. That is AppKit dev or `cli-service` territory, not auth.

### 6. Startup verification

The verification endpoint depends on the upstream kind:

| Kind      | Endpoint                          | Identity source                                                                 |
| --------- | --------------------------------- | ------------------------------------------------------------------------------- |
| workspace | `GET /api/2.0/preview/scim/v2/Me` | `userName`; `x-databricks-org-id` response header is logged as the workspace id |
| account   | account-level SCIM `Me`           | `userName`                                                                      |
| app       | `GET /` with `redirect: "manual"` | a 2xx or 3xx to an in-app path passes; 401 or 403 fails                         |

Apps expose no standard identity route, so a route config can name a `verifyPath`, such as AITR's `/api/whoami`. AppKit's bundled docs say Apps reject PATs, so the verification error for an app 401 notes that an OAuth (U2M or M2M) profile is required.

### 7. CLI

The command is `packages/js/cli/dbx-tools/src/auth-proxy/`:

- `cli.ts` defines `buildProgram`, and `options.ts` defines `AuthProxyCliOptionsSchema`, bound through `@dbx-tools/cli-args`.
- It is registered with `addForwardedCommand(program, "auth-proxy", ...)` in `src/cli.ts`.
- Flags project onto `AuthProxyConfigSchema`. `--config <file>` loads JSON, and flags override file values.
- Service install and tray come from `@dbx-tools/cli-service`, as in the model gateway.

The name `auth-proxy` was chosen over `auth proxy` as a subcommand because the proxy is a long-running server with its own service lifecycle, while `dbx auth` subcommands are one-shot credential operations.

### 8. Listener bearer middleware ownership

The model gateway CLI owns `gatewayBearerMiddleware` (loopback allowed, SHA-256 digest comparison) in `cli/dbx-tools/src/model-gateway/server.ts`. That logic moves into `@dbx-tools/auth-proxy` as a framework-neutral `verifyListenerBearer(request, digest)`. The model gateway then imports it, so the "non-loopback requires a bearer" rule has one owner.

### 9. Model gateway adoption

`ProfileFallback.createFetch` keeps its ordering, cooldowns, and 429 semantics. Its per-attempt URL rebasing and authentication become `createAuthFetch({ profile, upstream: workspaceHost })` calls, with one cached fetch per profile. `transport.ts` `fetchDatabricks` keeps buffering JSON bodies and calls the same per-profile auth fetch. The gateway still owns sanitization, SSE repair, and its response-header blocklist.

A raw `/serving-endpoints/*` passthrough route is not added in this change. It falls out later by mounting `createAuthProxyHandler` under the gateway.

## Risks / Trade-offs

- [Dynamic routing turns the proxy into a credential oracle for any local process] → Loopback-only default, a Databricks-host allowlist, and an optional bearer token. Dynamic mode is off unless enabled.
- [The app host formats come from observed URLs on AWS, Azure, and GCP, not from official docs] → The parser is table-driven and covered by tests. `hosts[]` overrides handle forms the table misses, and unknown `databricksapps.com` shapes classify as app with no workspace id, which falls through to origin or explicit matching.
- [`preserve` lets a caller forward a stale or wrong token] → This is intended. Operators choose `replace` and `strip` for untrusted callers, and the default for routes with a `fallback` sibling is documented in the README.
- [The server surface cannot replay a 401 for streamed bodies] → The spec states this. Tokens are refreshed proactively before expiry (`refreshBufferMs`), so 401s should be rare.
- [`inferTarget` now recognizes Azure and GCP account hosts, which changes the inferred target for those profiles from workspace to account] → This corrects a misclassification. It is covered by a regression test, and only profiles that also set an account id are affected.
- [The `fetchWorkspace` signature change affects every caller] → The default stays `replace`, and the new options are additive. Every in-repo caller is checked in one pass.
- [Interactive U2M login from a background service would hang] → `login` defaults to false for every run. The README points to `dbx auth login --profile <name>`.

## Migration Plan

The work is additive and lands in lockstep:

1. Add the shared-core URL parser and switch auth-gate and auth to it.
1. Extend `fetchWorkspace`.
1. Add the package.
1. Move the bearer verifier.
1. Switch the gateway forwarding.
1. Add the CLI and docs.

Rollback is a revert of the change, because no persisted state or wire contract changes. External consumers such as the AITR proxy adopt it at their own pace.

## Open Questions

- Do unified (SPOG) workspace hosts require `X-Databricks-Org-Id` in addition to `x-databricks-workspace-id`? This could not be verified from docs. The header plan has a configurable extra-header slot, so adding it later does not change the specs.
- Do sovereign or government clouds use other Apps or workspace domains? This only adds rows to the classification table.
