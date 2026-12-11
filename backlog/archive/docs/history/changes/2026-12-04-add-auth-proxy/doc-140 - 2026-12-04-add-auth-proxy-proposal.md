---
id: doc-140
title: 2026-12-04-add-auth-proxy - proposal
type: other
created_date: '2026-12-11T22:44:45Z'
updated_date: '2026-12-11T22:58:38Z'
---
> Imported supporting material for [TASK-9](../../../../tasks/task-9%20-%202026-12-04-add-auth-proxy.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

Local tools, dev servers, SDKs without Databricks auth, and agents often need to call a Databricks upstream: a workspace REST API, a Serving Endpoint, or a Databricks App such as `https://ai-transformation-queue-7474644928866155.aws.databricksapps.com/`. Each caller currently resolves a profile, mints a token, and attaches headers by hand. The AITR dev server in `lakespan/vendor/aitr-source/proxy.ts`, the tunnel wrapper, the Lakebox route proxy, and the model gateway each contain their own version of that wiring. dbx-tools already owns credential resolution in `@dbx-tools/auth` and authenticated workspace fetch in `@dbx-tools/databricks` (`fetchWorkspace`). Nothing turns those into one reusable forwarding layer that:

- resolves the upstream's profile from the URL;
- adds auth only when the caller has not set it;
- runs as a library, an in-process handler, or a local proxy CLI.

## What Changes

- Add `@dbx-tools/auth-proxy` (`packages/js/node/auth-proxy`), a Node and Bun library that decides, for each outbound request, the upstream, the profile, and the headers to add. It provides three entry points:
  - an auth-injecting `fetch`;
  - a transport-agnostic request handler;
  - a `node:http` reverse-proxy server built on the repository's existing `http-proxy-3` dependency, with WebSocket upgrade support.
- Add a pure Databricks URL parser to `@dbx-tools/shared-core`, next to its existing `urlBuilder` and `isLoopbackHost` network utilities. It parses the following host forms into a typed descriptor:
  - workspace hosts on AWS, Azure (`adb-<workspaceId>`), and GCP (`<workspaceId>.<n>.gcp.databricks.com`);
  - account-console hosts on all three clouds;
  - Databricks Apps hosts in their observed forms: `<app>-<id>.aws.databricksapps.com`, `<app>-<id>.<shard>.azure.databricksapps.com`, `<app>-<id>.gcp.databricksapps.com`, and staging and dev tiers.

  The existing ad hoc checks move to it:
  - the auth-gate `.databricksapps.com` origin suffix check;
  - the `@dbx-tools/auth` `inferTarget` comparison, which recognizes only `accounts.cloud.databricks.com`;
  - the `@dbx-tools/databricks` `getWorkspaceId` digit-run regex fallback;
  - the Zerobus per-cloud domain ternary and its DNS-only provider lookup.

- Add workspace object links to the same module: one table of UI paths (jobs, warehouses, Genie spaces, experiments, apps, serving endpoints, Unity Catalog objects, and others) that builds links and is read in reverse when parsing. `appkit-mastra` MLflow experiment links adopt it.
- Add upstream resolution to auth-proxy on top of that parser. It matches the descriptor to a configured profile by explicit rule, exact host, or workspace id. Ambiguous or unmatched upstreams fail closed. They never fall back silently to a default profile.
- Add an injection header policy:
  - `preserve` (default) adds `authorization` and `x-databricks-workspace-id` only when they are absent;
  - `replace` always overwrites them;
  - an optional strip list removes inbound identity headers (`cookie`, `x-forwarded-*`) before injection, for untrusted local clients.
- Support three ways to route requests: a static upstream (one listener, one upstream, one profile); ordered path and host route rules, including a non-Databricks fallback target; and dynamic host routing. In dynamic host routing the client addresses the proxy as `<upstream-host>.localhost:<port>` or as `/<upstream-host>/<path>`, and the proxy resolves the profile from that host.
- Add an optional startup identity probe that confirms the profile can reach each static upstream and reports the identity in use.
- Add a `dbx auth-proxy` CLI command whose options are defined in one Zod schema through `@dbx-tools/cli-args`. It can load a JSON route config file and offers `cli-service` lifecycle like the model gateway. It binds loopback by default and requires a bearer token for any non-loopback bind.
- Extend `@dbx-tools/databricks` `fetchWorkspace` with the header policy, so preserve-or-replace is decided in one place. Today it always deletes the caller's `authorization` and workspace-id headers.
- Move the model gateway's path-preserving multi-profile forwarding (`ProfileFallback.createFetch`) and its upstream-URL rebasing onto the auth-proxy fetch. Protocol translation, model routing, body sanitization, SSE repair, and per-model 429 cooldowns stay in the gateway.
- Out of scope:
  - browser access to apps through the proxy (cookie, HTML, and browser OAuth rewriting); some apps may work, but clients are API callers, SDKs, and agents;
  - HTTPS `CONNECT` forward proxying with header injection, because it requires TLS interception with a local CA;
  - HTTP/2 and HTTP/3 listeners;
  - running the proxy inside a Lakebox.

  The design records each as a follow-up and explains why.

## Capabilities

### New Capabilities

- `databricks-address`: Parses Databricks URLs into typed addresses (workspace, account, app, optional object), builds workspace object links, and matches addresses to configured profiles deterministically, failing closed on ambiguity.
- `auth-proxy`: Adds Databricks credentials to requests bound for resolved upstreams under an explicit header policy. Covers the fetch, handler, and reverse-proxy server surfaces, the route configuration, upstream allowlisting, WebSocket upgrades, startup verification, and the `dbx auth-proxy` CLI.

### Modified Capabilities

None. No existing spec covers authentication, workspace fetch, or the model gateway transport.

## Impact

- **`@dbx-tools/shared-core`:** new browser-safe `databricks-address` module. `@dbx-tools/auth` (`inferTarget`) and `@dbx-tools/auth-gate` (`hasTrustedRequestOrigin`) adopt it. `@dbx-tools/databricks` (`getWorkspaceId`) and `@dbx-tools/databricks-zerobus` also adopt it. Azure and GCP account hosts are now inferred as account targets, and host-derived workspace ids no longer come from arbitrary digit runs.
- **New package:** `packages/js/node/auth-proxy`, with dependencies on `@dbx-tools/auth`, `@dbx-tools/databricks`, `@dbx-tools/shared-core`, `http-proxy-3`, and `zod`. It is registered through Projen (`.projenrc.ts` / `projenrc/**`) and gets a generated barrel and README docs.
- **`@dbx-tools/auth`:** read-only consumer. It uses `listProfiles`, `createAuthClient`, `AuthClient.headers`, `WORKSPACE_ID_HEADER`, and `DEFAULT_ACCESS_TOKEN_HEADER`, and caches one `AuthClient` per profile, because each client has its own in-memory credential store.
- **`@dbx-tools/databricks`:** `fetchWorkspace` gains a header-policy option. Its default behavior for existing callers stays `replace`.
- **`@dbx-tools/appkit-model-gateway`:** `profile-fallback.ts` delegates forwarding and auth to the auth-proxy fetch. Routes and wire behavior are unchanged.
- **Model gateway CLI:** the listener bearer check (`gatewayBearerMiddleware`) moves into `@dbx-tools/auth-proxy`, and the gateway imports it.
- **CLI:** new `packages/js/cli/dbx-tools/src/auth-proxy/` command, registered in `src/cli.ts`, with a generated CLI reference (`bun run docs:cli`).
- **Security surface:** the proxy holds live workspace credentials. Loopback binding, upstream allowlisting, strip-on-cross-origin-redirect, and no token logging are requirements, not options.
- **Possible later consumers:** the AITR dev proxy, the tunnel wrapper, the `@dbx-tools/lakebox` REST `LakeboxAuth` seam, and the Lakebox route proxy. Adopting them is outside this change.
