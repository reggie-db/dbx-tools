---
id: doc-221
title: >-
  2026-12-07-support-authenticated-tunnel-dev-obo-boundary -
  specs/tunnel-ingress-authorization/spec
type: specification
created_date: '2026-12-11T22:45:44Z'
updated_date: '2026-12-11T22:59:01Z'
---
> Imported supporting material for [TASK-19](../../../../../../tasks/task-19%20-%202026-12-07-support-authenticated-tunnel-dev-obo-boundary.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Ensures inbound development tunnel authorization matches application routing and does not treat unknown authorities or client-supplied identity headers as authenticated ingress.

## ADDED Requirements

### Requirement: Protected paths match the server routing semantics

The system SHALL require the same gate session for every request spelling that the application server routes to a protected endpoint. Case variation and server-equivalent path forms SHALL NOT downgrade a protected API or configured protected path into an open static request.

#### Scenario: Mixed-case API path

- **GIVEN** a server whose default routing treats API paths case-insensitively
- **WHEN** an unauthenticated tunnel visitor requests `/API/private-data` or `/Api/private-data`
- **THEN** the request receives the same gate denial as `/api/private-data`
- **AND** no protected endpoint executes

#### Scenario: Configured protected path

- **GIVEN** a case-insensitive server and a protected `/tools` path prefix
- **WHEN** an unauthenticated tunnel visitor requests a server-equivalent case variant or trailing-slash form
- **THEN** the gate denies access before the endpoint executes

### Requirement: Unknown local ingress authorities fail closed

On a tunnel-enabled local listener, requests SHALL be classified from their original authority and connection context before application identity is trusted. Requests with an unrecognized authority SHALL be rejected before reaching privileged routes. Forwarding headers SHALL NOT establish an authority or convert public traffic into trusted loopback or deployed-platform ingress.

#### Scenario: Unknown Host with asserted identity

- **GIVEN** a local listener configured for one public tunnel authority
- **WHEN** a request uses a different non-loopback Host and includes a claimed forwarded email or access token
- **THEN** the request is rejected before application code or credential-backed tools run
- **AND** the asserted headers do not establish an authenticated caller

#### Scenario: Forwarded host impersonation

- **WHEN** a request names an unknown Host but puts the configured public authority in a forwarded-host header
- **THEN** it remains unrecognized and is rejected

#### Scenario: Ordinary same-origin loopback request

- **GIVEN** a genuine same-origin request to the listener's loopback authority and port
- **WHEN** the gate classifies the request
- **THEN** existing direct-local behavior is preserved without classifying it as a verified tunnel session

#### Scenario: Deployed platform ingress

- **GIVEN** a deployed application using its existing trusted platform ingress
- **WHEN** the platform forwards a normally authenticated request
- **THEN** the local development tunnel policy does not replace the platform's authentication boundary

### Requirement: Public identity headers are replaced only by verified session identity

Public tunnel traffic SHALL pass the owning inbound header policy before application execution. A successful session SHALL supply only its verified caller identity; client-supplied access tokens and identity claims SHALL not survive as trusted input. An absent, expired, malformed, or unauthorized session SHALL deny the protected request.

#### Scenario: Valid session with spoofed identity

- **GIVEN** a valid tunnel session for one visitor
- **WHEN** the request also asserts another email and a developer-shaped access token
- **THEN** downstream caller attribution identifies the verified visitor
- **AND** no client-supplied OBO token is exposed to application execution

#### Scenario: Invalid session and matching claimed email

- **WHEN** an invalid tunnel session is accompanied by a claimed allowed email
- **THEN** the protected request is denied regardless of the claim
