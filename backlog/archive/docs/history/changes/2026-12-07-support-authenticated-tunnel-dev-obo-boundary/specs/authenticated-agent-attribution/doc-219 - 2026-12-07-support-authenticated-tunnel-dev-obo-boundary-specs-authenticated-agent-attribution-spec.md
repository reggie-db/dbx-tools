---
id: doc-219
title: >-
  2026-12-07-support-authenticated-tunnel-dev-obo-boundary -
  specs/authenticated-agent-attribution/spec
type: specification
created_date: '2026-12-11T22:45:42Z'
updated_date: '2026-12-11T22:59:00Z'
---
> Imported supporting material for [TASK-19](../../../../../../tasks/task-19%20-%202026-12-07-support-authenticated-tunnel-dev-obo-boundary.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Provides request-bound authenticated caller identity to agent tools while keeping that caller separate from the Databricks principal used to execute tool operations.

## ADDED Requirements

### Requirement: Expose request-bound authenticated tunnel identity

The system SHALL expose verified tunnel identity through a public in-process API bound to the exact authenticated request. Consumers SHALL be able to obtain the verified email after the gate removes its session cookie. Identity SHALL be absent for unverified requests and SHALL NOT be constructible through client headers, request bodies, or request-context fields.

#### Scenario: Session cookie removed before application middleware

- **GIVEN** a request whose session the owning gate verified before stripping its authentication cookie
- **WHEN** an application or agent-context adapter reads the public authenticated-request API
- **THEN** it receives that request's verified tunnel email without reparsing a removed cookie or trusting a forwarded email

#### Scenario: Proof cannot move between requests

- **GIVEN** one request with a valid tunnel session and a separate request without one
- **WHEN** the separate request copies the first caller's claimed identity fields
- **THEN** no authenticated-request identity is returned for the separate request

### Requirement: Preserve verified caller attribution during development

When a trusted request has authenticated caller identity, the system SHALL retain it in agent context, memory ownership, per-user cache attribution, and trace attribution. Development-only discovery of the execution client's current user SHALL NOT overwrite that caller with the local developer or service principal.

#### Scenario: Tunnel caller differs from the execution client user

- **GIVEN** a verified tunnel caller and a service-principal-mode agent running in development
- **WHEN** the execution client's current-user response names a different developer or service principal
- **THEN** agent context and its caller-scoped memory, cache, and trace attribution retain the verified tunnel caller
- **AND** the Databricks execution credential remains unchanged

#### Scenario: Separate authenticated callers

- **GIVEN** two independently authenticated tunnel callers using the same execution principal
- **WHEN** they invoke agent operations
- **THEN** their authenticated caller identities and caller-scoped conversation or cache attribution remain separate

### Requirement: Private tools require trusted caller evidence

A tool that requires authenticated private ownership SHALL receive caller evidence only from trusted server context. Missing evidence SHALL fail closed. Browser-provided agent context, forwarded email, a development current-user lookup, or the execution principal alone SHALL NOT establish private caller ownership or namespace authorization.

#### Scenario: Client supplies private owner email

- **WHEN** a caller without trusted authentication supplies an owner email in an agent request-context payload
- **THEN** the private operation is denied without reading that owner's graph or private records

#### Scenario: Verified caller lacks namespace authorization

- **GIVEN** trusted caller evidence but no authorization for a requested private namespace
- **WHEN** the caller invokes the private operation
- **THEN** the operation remains denied
- **AND** authenticated email alone does not grant shared namespace or collection access

### Requirement: Authentication evidence does not imply execution credentials

Agent attribution SHALL keep tunnel authentication evidence distinct from Databricks OBO capability. Existing OBO-only operations SHALL continue requiring genuine Databricks user credentials, and no new service-principal fallback SHALL be introduced by preserving the tunnel caller.

#### Scenario: Email-authenticated caller invokes an OBO-only operation

- **GIVEN** verified tunnel email evidence without a Databricks user credential
- **WHEN** the caller invokes an operation requiring Databricks OBO
- **THEN** the operation returns its existing missing-user-credential failure
- **AND** it does not borrow the developer's credential or silently switch identity modes
