---
id: doc-253
title: Specification - auth-proxy
type: specification
created_date: '2026-12-11T22:46:07Z'
updated_date: '2026-12-11T22:48:36Z'
---
# auth-proxy Specification

## Purpose

Adds Databricks credentials to HTTP requests bound for resolved Databricks upstreams under an explicit header policy. It is available as a library fetch, an embeddable request handler, a local reverse proxy, and a `dbx auth-proxy` CLI command.

## Requirements

### Requirement: Inject only missing credentials by default

Under the default `preserve` policy, the system SHALL add the selected profile's `authorization` header only when the request has none. It SHALL add `x-databricks-workspace-id` only when the request has none and the workspace id is known. It SHALL leave all other request headers unchanged.

#### Scenario: Unauthenticated request

- **GIVEN** a request to a resolved workspace upstream with no `authorization` header
- **WHEN** the request is forwarded
- **THEN** the upstream receives `authorization` from the selected profile and `x-databricks-workspace-id` when the profile or host provides one

#### Scenario: Caller supplied its own token

- **GIVEN** a request that already carries `authorization: Bearer <caller token>`
- **WHEN** the request is forwarded under `preserve`
- **THEN** the upstream receives the caller's token unchanged
- **AND** no profile credential is minted for that request

### Requirement: Replace and strip policies

The system SHALL support a `replace` policy that always overwrites the injected headers. It SHALL support a configurable strip list that removes named inbound headers before injection. The built-in identity preset covers `authorization`, `cookie`, `x-databricks-workspace-id`, and `x-forwarded-access-token`, `-email`, `-preferred-username`, and `-user`.

#### Scenario: Untrusted local client

- **GIVEN** a route configured with `replace` and the identity strip preset
- **WHEN** a local client request carrying `cookie` and `x-forwarded-email` is forwarded
- **THEN** the upstream receives neither inbound header and receives the profile's `authorization`

### Requirement: Credential refresh on rejection

When the system injected the credential and the upstream returns 401, it SHALL refresh that profile's credential once and retry. It SHALL retry only if the request body can be replayed. It SHALL NOT retry a request whose `authorization` came from the caller.

#### Scenario: Expired cached token

- **GIVEN** an injected token that the upstream rejects with 401 and a request without a body
- **WHEN** the response arrives
- **THEN** the system forces a credential refresh and retries once, returning the retry's response

#### Scenario: Streamed upload rejected

- **GIVEN** an injected token rejected with 401 on a request whose body was streamed
- **WHEN** the response arrives
- **THEN** the system returns the 401 to the client without retrying

### Requirement: App sign-in redirects become 403

When a Databricks App upstream answers a credentialed request with a redirect to an `/oidc/` sign-in path, the system SHALL treat it as a rejected credential. It SHALL refresh once, as for a 401. If the retry is also redirected, it SHALL return 403 with a JSON error naming the upstream and profile instead of the redirect.

#### Scenario: App does not accept the profile token

- **GIVEN** an app that redirects every request from profile `FEVM-SERVERLESS-9CEFOK` to `/oidc/oauth2/v2.0/authorize`
- **WHEN** a client requests the app through the proxy
- **THEN** the proxy refreshes the credential once, then returns 403 with error code `app_credential_rejected`, the app origin, and the profile, and no `Location` header

#### Scenario: Expired cached token

- **GIVEN** the first request is redirected to sign-in and the refreshed credential is accepted
- **WHEN** the response arrives
- **THEN** the client receives the app's response

### Requirement: Credentials go only to allowed upstreams

The system SHALL send profile credentials only to upstreams classified as Databricks or declared in configuration. A request whose target is not allowed SHALL be rejected with 502 or forwarded to a configured non-credentialed fallback, never with injected credentials. When a redirect points to a different origin, injected credentials SHALL be removed.

#### Scenario: Dynamic host to a foreign domain

- **GIVEN** dynamic host routing is enabled
- **WHEN** a client addresses the proxy as `attacker.example.com.localhost:8787`
- **THEN** the proxy rejects the request and mints no credential

#### Scenario: Cross-origin redirect

- **GIVEN** an upstream responds with a redirect to another origin
- **WHEN** the redirect is followed by the library fetch
- **THEN** the follow-up request carries no injected `authorization`

### Requirement: Routing modes

The system SHALL route each inbound request in one of three ways:

- a static upstream;
- ordered route rules that match a path prefix and/or host, each with its own upstream, profile, and policy, ending in an optional fallback target that receives no credentials;
- dynamic host routing, where the upstream is named by a `/<upstream-host>/` path prefix (the primary form) or, for clients that accept only a host, by an `<upstream-host>.localhost` Host header.

#### Scenario: Local UI with a live backend

- **GIVEN** rules sending `/api/` and `/files/` to a Databricks App with a static profile and everything else to `http://127.0.0.1:8766`
- **WHEN** the client requests `/api/whoami` and `/index.html`
- **THEN** `/api/whoami` reaches the app with injected credentials and `/index.html` reaches the local target without them

#### Scenario: Dynamic host routing for a host-only client

- **GIVEN** subdomain routing is enabled on port 8787 for a client that accepts only a host, not a base path
- **WHEN** a client requests `http://ai-transformation-queue-7474644928866155.aws.databricksapps.com.localhost:8787/api/whoami`
- **THEN** the request is forwarded to `https://ai-transformation-queue-7474644928866155.aws.databricksapps.com/api/whoami` using the profile matched by workspace id

### Requirement: Path-addressed upstreams

In path-host mode the first path segment names the upstream host. A request to `/<host>/<rest>` SHALL be forwarded to `https://<host>/<rest>` with the query string preserved. A first segment is a host only if the shared Databricks URL parser recognizes it or a configured override declares it. Otherwise the request goes to the configured fallback or gets 404, with no credentials.

#### Scenario: Serving endpoint through a base URL

- **GIVEN** a client configured with base URL `http://127.0.0.1:3333/dbc-1a2b3c4d-5e6f.cloud.databricks.com/serving-endpoints`
- **WHEN** it posts to `<base>/chat/completions`
- **THEN** the request reaches `https://dbc-1a2b3c4d-5e6f.cloud.databricks.com/serving-endpoints/chat/completions` with the matched profile's credentials

#### Scenario: Databricks App through a path

- **WHEN** a client requests `http://127.0.0.1:3333/ai-transformation-queue-7474644928866155.aws.databricksapps.com/api/whoami?x=1`
- **THEN** the request reaches `https://ai-transformation-queue-7474644928866155.aws.databricksapps.com/api/whoami?x=1` using the profile matched by workspace id

#### Scenario: First segment is not a known host

- **WHEN** a client requests `http://127.0.0.1:3333/example.com/anything` or `http://127.0.0.1:3333/static/app.js`
- **THEN** the proxy mints no credential and returns 404, or sends the request to the configured fallback without credentials

### Requirement: Path-host redirects stay under the prefix

In path-host mode the proxy SHALL rewrite a response `Location` that points at the same upstream origin to the matching `/<host>/...` proxy path. It SHALL rewrite a `Location` that points at another recognized Databricks host to that host's proxy path. It SHALL leave any other `Location` unchanged. Response cookies are passed through unchanged.

#### Scenario: Same-origin redirect

- **GIVEN** the upstream responds `302 Location: https://<host>/login?next=/app`
- **WHEN** the response reaches the client
- **THEN** the client sees `Location: /<host>/login?next=/app`

#### Scenario: Redirect to an identity provider

- **GIVEN** the upstream redirects to `https://login.microsoftonline.com/...`
- **WHEN** the response reaches the client
- **THEN** the `Location` is unchanged and no credential is sent to that host

### Requirement: Path-host is on by default without a static upstream

When the CLI starts with neither a static upstream nor route rules, path-host mode SHALL be enabled, so one proxy address serves every configured profile. When a static upstream or route rules are configured, path-host mode SHALL be off unless explicitly enabled. When both are on, route rules SHALL be evaluated first.

#### Scenario: Bare start

- **WHEN** the operator runs `dbx auth-proxy --port 3333` with no upstream or config file
- **THEN** `http://127.0.0.1:3333/<databricks-host>/<path>` forwards to that host for any host whose profile resolves

### Requirement: Streaming and WebSocket passthrough

The proxy SHALL stream request and response bodies without buffering, including server-sent events. It SHALL forward WebSocket upgrades under the same routing and header policy as HTTP requests. When the client disconnects, the proxy SHALL abort the upstream request.

#### Scenario: Server-sent events

- **WHEN** a client calls a Serving Endpoint with `stream: true` through the proxy
- **THEN** events reach the client as the upstream emits them

#### Scenario: WebSocket upgrade

- **WHEN** a client opens a WebSocket on a credentialed route
- **THEN** the upgrade reaches the upstream with injected credentials and frames flow in both directions

### Requirement: Library surfaces share one decision path

The package SHALL expose an auth-injecting fetch, a request handler usable from Bun, Node, and AppKit hosts, and a standalone reverse-proxy server. All three SHALL apply the same resolution, policy, and allowlist decision, so a given request receives identical upstream and header treatment from each.

#### Scenario: Fetch and proxy agree

- **GIVEN** the same configuration
- **WHEN** one request is sent through the fetch and an identical one through the proxy server
- **THEN** both reach the same upstream URL with the same injected header names

### Requirement: Credential caching per profile

The system SHALL reuse one credential lifecycle per profile across requests and SHALL refresh tokens before they expire. Concurrent requests for the same profile SHALL NOT trigger parallel logins. An interactive login SHALL happen only when the operator has enabled it.

#### Scenario: Concurrent requests

- **GIVEN** 50 concurrent requests for one profile with an expired cached token
- **WHEN** they are forwarded
- **THEN** exactly one token acquisition occurs and all requests use its result

### Requirement: Startup verification

When verification is enabled, the proxy SHALL confirm at startup that each statically configured upstream accepts the profile's credential. It SHALL report the authenticated identity. If verification fails, it SHALL exit with an error naming the upstream, profile, and HTTP status.

#### Scenario: App rejects a personal access token

- **GIVEN** a static app upstream and a profile whose credential the app rejects with 401
- **WHEN** the proxy starts with verification enabled
- **THEN** it exits non-zero with an error naming the app origin, the profile, and status 401

### Requirement: Safe listener defaults

The proxy SHALL bind `127.0.0.1` by default. Binding a non-loopback address SHALL require a configured bearer token, and the proxy SHALL reject requests that do not present it. That token SHALL be stripped before forwarding. Tokens and credential values SHALL never be logged.

#### Scenario: Public bind without a token

- **WHEN** the proxy is started on `0.0.0.0` without a bearer token
- **THEN** startup fails with an error explaining that a bearer token is required

#### Scenario: Gateway bearer is not forwarded

- **GIVEN** a non-loopback proxy with a bearer token
- **WHEN** a client presents that token
- **THEN** the upstream receives the profile credential, not the proxy bearer token

### Requirement: CLI command

The `dbx auth-proxy` command SHALL start the proxy from flags or from a JSON route configuration file validated against the published configuration schema. It SHALL print the listen URL and each static route with its profile and verified identity. It SHALL be installable as a current-user service.

#### Scenario: Static upstream from flags

- **WHEN** the operator runs `dbx auth-proxy --profile FEVM-AI-TRANSFORMATION --upstream https://ai-transformation-queue-7474644928866155.aws.databricksapps.com --port 8765`
- **THEN** `http://127.0.0.1:8765/<path>` forwards to the app with that profile's credentials

#### Scenario: Invalid configuration file

- **WHEN** the configuration file contains a route with no upstream and no fallback
- **THEN** the command exits non-zero with the schema path of the invalid field

### Requirement: Fetch preserves caller cancellation and redirect semantics

The auth-injecting fetch SHALL honor a Request input's signal and redirect mode,
with explicit init values taking precedence. Redirect-error mode SHALL reject
before a follow-up request; manual mode SHALL return the redirect. Redirects that
change POST to GET SHALL remove the previous body and body-specific headers.
A 303 following HEAD SHALL preserve HEAD.

#### Scenario: POST redirected to GET

- **WHEN** a POST receives a 301, 302, or 303 followed under follow mode
- **THEN** the follow-up GET has no retained POST body or body-specific headers

#### Scenario: Request signal and explicit override

- **WHEN** the source Request is aborted without an explicit init signal override
- **THEN** the upstream request receives cancellation
- **AND** an explicit init signal instead controls cancellation when provided

#### Scenario: Redirect policy

- **WHEN** an upstream redirects under redirect-error mode
- **THEN** fetch rejects without issuing a second request
- **AND** manual mode returns the redirect while HEAD remains HEAD after a 303
