---
id: doc-220
title: >-
  2026-12-07-support-authenticated-tunnel-dev-obo-boundary -
  specs/tunnel-development-identity/spec
type: specification
created_date: '2026-12-11T22:45:43Z'
updated_date: '2026-12-11T22:59:01Z'
---
> Imported supporting material for [TASK-19](../../../../../../tasks/task-19%20-%202026-12-07-support-authenticated-tunnel-dev-obo-boundary.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Coordinates authenticated public development tunnels with local development OBO so public visitors can authenticate without receiving the developer's Databricks credentials.

## ADDED Requirements

### Requirement: Configure the development identity boundary before listening

For a configured authenticated public development tunnel, the system SHALL establish a compatible local OBO policy before the native server listens. Gate login routes SHALL remain reachable without local developer credentials, and protected application routes SHALL continue to require a verified gate session.

#### Scenario: Development profile and authenticated tunnel

- **GIVEN** development mode, an explicit Databricks user profile, and a configured public tunnel with its authentication gate
- **WHEN** the application starts and a visitor opens the public login route
- **THEN** the visitor receives the gate login or status response instead of a local-OBO-only 403
- **AND** a protected API request without a gate session receives the gate's authentication denial

#### Scenario: Native server has no request-scoped OBO exclusion

- **GIVEN** a native server version whose supported compatibility control is process-wide
- **WHEN** the system prepares an authenticated development tunnel
- **THEN** it disables native local OBO emulation before the server starts
- **AND** it explains that direct-loopback requests in that process also lack automatic developer OBO injection

### Requirement: Preserve explicit configuration and untunneled behavior

The system SHALL preserve native local OBO behavior when no usable public tunnel is configured and SHALL preserve an explicit disablement. A conflicting explicit OBO enablement SHALL stop authenticated tunnel startup with actionable guidance before public exposure, rather than being silently overridden.

#### Scenario: No configured tunnel transport

- **GIVEN** development mode and a configured Databricks user profile without usable public tunnel configuration
- **WHEN** the application starts
- **THEN** the existing same-origin loopback OBO behavior remains unchanged

#### Scenario: Explicit native disablement

- **GIVEN** a configured public development tunnel and explicit local OBO disablement
- **WHEN** the application starts
- **THEN** that setting remains disabled and gate authentication is available

#### Scenario: Conflicting explicit enablement

- **GIVEN** a native server without a compatible request-scoped exclusion and an operator who explicitly enables local OBO alongside an authenticated public tunnel
- **WHEN** the application prepares the tunnel
- **THEN** startup fails before the public tunnel is exposed
- **AND** the error explains the supported disablement and its direct-loopback consequence without printing credentials

### Requirement: Tunnel email authentication never supplies Databricks OBO

A verified tunnel email SHALL NOT cause the system to inject a developer token, mint Databricks user credentials, or mark the request as Databricks OBO. Application identity defaults SHALL remain unchanged, including rejection by operations that require a genuine user credential.

#### Scenario: Verified tunnel visitor without a Databricks token

- **GIVEN** a valid tunnel session for one email and a different developer profile configured on the host
- **WHEN** the visitor reaches an application operation
- **THEN** the operation receives no developer access token or developer OBO caller scope
- **AND** an OBO-required operation fails according to its existing identity policy

#### Scenario: Explicit service-principal application policy

- **GIVEN** a valid tunnel session and an application operation explicitly configured for service-principal execution
- **WHEN** the operation executes
- **THEN** it uses its configured execution principal while retaining the visitor's authenticated caller attribution
- **AND** the tunnel integration does not widen application permissions or private data scope

### Requirement: Compatibility coordination requires the owning authentication gate

Automatic compatibility changes for authenticated development tunnels SHALL require the owning gate to be configured for the exposed public authorities. Missing or mismatched gate configuration SHALL fail before public exposure. The system SHALL NOT infer gate protection from forwarded identity headers or from a transport process merely running.

#### Scenario: Configured transport without a matching gate

- **GIVEN** a development tunnel whose public authority lacks the owning authentication gate
- **WHEN** automatic development identity coordination is requested
- **THEN** startup fails with the missing or mismatched gate configuration identified
- **AND** no unauthenticated public application listener is exposed by that coordination
