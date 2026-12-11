---
id: doc-162
title: >-
  2026-12-06-audit-repository-ownership-and-quality -
  specs/persistent-port-tunnels/spec
type: specification
created_date: '2026-12-11T22:45:01Z'
updated_date: '2026-12-11T22:58:44Z'
---
> Imported supporting material for [TASK-11](../../../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Exposes arbitrary local HTTP ports through persistent independently managed
public tunnels without requiring an AppKit application lifecycle.

## ADDED Requirements

### Requirement: Tunnel arbitrary local ports without AppKit startup

The standalone tunnel runtime and CLI SHALL expose an existing local HTTP port
without constructing an AppKit application or requiring Databricks credentials.
AppKit plugin lifecycle and request tagging SHALL remain in the dedicated adapter.
Optional email delivery SHALL remain distinguishable from transport-only imports.

#### Scenario: Non-AppKit upstream

- **GIVEN** an ordinary local HTTP server and configured tunnel credentials
- **WHEN** the operator starts its tunnel through the standalone CLI
- **THEN** the public route reaches that port without an AppKit application
- **AND** transport-only package use does not eagerly load AppKit

### Requirement: Saved routes outlive upstream availability

The route service SHALL load persisted subdomain/port routes, run one supervised
Portr client for the compatible saved routes, and keep their local proxies alive
while upstream applications are offline. Store changes SHALL reconcile routes
without requiring project directories. A failed start SHALL remain retryable.

#### Scenario: Upstream restart

- **GIVEN** a registered saved route whose upstream application stops
- **WHEN** a request reaches that route and the application later returns
- **THEN** the offline request fails as an upstream error, not an uncaught proxy exception
- **AND** subsequent requests recover without unregistering the saved route

#### Scenario: Route store changes or transient startup fails

- **WHEN** routes are added, updated, or removed, or a startup attempt fails
- **THEN** the coordinator reconciles the desired persisted set
- **AND** it releases replaced resources and retries failed desired starts

### Requirement: Local upstream Host rewriting has an explicit escape hatch

Tunnel proxies SHALL rewrite the upstream Host to the local target by default,
retain the original public host in the forwarded-host header, and permit explicit
Host preservation for upstreams that require it.

#### Scenario: Vite upstream

- **WHEN** a request for a public tunnel hostname reaches a default-configured proxy
- **THEN** the local upstream sees its loopback target as Host
- **AND** an explicit rewrite disablement preserves the public Host instead

### Requirement: Azure FRP sessions own private independent resources

Managed FRP startup SHALL preserve path-prefix routing, create a private config
per client, and own its proxy, configuration, and supervisor through teardown.
Partial startup failures SHALL close resources already created. Repeated stop
SHALL be safe and SHALL NOT mutate another session's config or the caller's input.

#### Scenario: Concurrent Azure FRP sessions

- **WHEN** two managed sessions start under one home directory
- **THEN** each uses its own owner-only configuration in a private directory
- **AND** stopping or restarting one cannot replace the other's configuration

#### Scenario: Offline upstream or failed setup

- **WHEN** an FRP path proxy cannot reach its upstream or a later startup step fails
- **THEN** HTTP upstream failure returns 502 and failed upgraded sockets close
- **AND** a setup failure releases the partially created listener/configuration
- **AND** successful path-prefix routing still strips only the configured prefix

### Requirement: Registration health errors participate in recovery

Portr supervision SHALL treat public probe exceptions and timeouts as failed
checks under the existing consecutive-failure policy. An accepted offline-local
registration response SHALL not itself force the registered client to restart.

#### Scenario: Repeated probe transport failures

- **WHEN** the configured consecutive-failure threshold is reached
- **THEN** the supervisor stops and replaces the stuck client
- **AND** a single transient probe failure remains below the default threshold

### Requirement: Authentication request limits follow the authentication database

Independent gates backed by different authentication databases SHALL NOT consume
one another's request budgets merely because they share a process. Gates using
the same database SHALL share native rate-limit state across runtime restarts.
Existing request windows and limits SHALL remain unchanged.

#### Scenario: Independent databases in one process

- **WHEN** one gate exhausts a client's OTP request budget
- **THEN** another gate using a different database still accepts that client
- **AND** the exhausted gate remains rate limited

#### Scenario: Shared database and restart

- **WHEN** concurrent gate runtimes use the same authentication database
- **THEN** native database-backed request limits apply to their combined requests
- **AND** restarting a runtime does not reset an exhausted budget
