---
id: doc-166
title: >-
  2026-12-06-audit-repository-ownership-and-quality -
  specs/web-search-egress/spec
type: specification
created_date: '2026-12-11T22:45:04Z'
updated_date: '2026-12-11T22:58:45Z'
---
> Imported supporting material for [TASK-11](../../../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Keeps web fetching on validated public network addresses through connection
establishment, redirects, TLS verification, and cancellation.

## ADDED Requirements

### Requirement: Validate the addresses actually used for connections

Web fetching SHALL bind its public-address policy to the transport's actual DNS
lookup. Every redirect SHALL resolve and validate again. A transport path or
automatic negotiation connection that bypasses this enforcement SHALL not run.
Private, mixed public/private, and invalid DNS answers SHALL fail before a target
connection. Original hostname and TLS server-name/certificate validation SHALL
remain intact.

#### Scenario: Rebinding DNS

- **GIVEN** a hostname that changes from a public answer to a private answer
- **WHEN** the transport attempts a connection or follows a redirect
- **THEN** it cannot connect to the private answer through a second unchecked lookup

#### Scenario: HTTPS identity

- **WHEN** an allowed hostname is pinned to its validated address
- **THEN** the request retains its hostname for Host and TLS SNI
- **AND** an invalid server certificate is rejected

### Requirement: Cancellation covers resolution and response streaming

An aborted web-fetch request SHALL stop pending DNS/connection work and response
consumption without admitting an unvalidated fallback transport.

#### Scenario: Abort while DNS or response data is pending

- **WHEN** the caller aborts during resolution or response streaming
- **THEN** the operation terminates through its cancellation path
- **AND** no later pending result opens an unchecked target connection
