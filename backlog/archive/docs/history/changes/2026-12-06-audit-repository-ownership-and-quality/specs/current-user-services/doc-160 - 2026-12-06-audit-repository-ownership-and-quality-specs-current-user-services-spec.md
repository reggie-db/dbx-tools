---
id: doc-160
title: >-
  2026-12-06-audit-repository-ownership-and-quality -
  specs/current-user-services/spec
type: specification
created_date: '2026-12-11T22:45:00Z'
updated_date: '2026-12-11T22:58:44Z'
---
> Imported supporting material for [TASK-11](../../../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Keeps current-user services independently addressable, safely stoppable,
and free of service credential values in child-process argument lists.

## ADDED Requirements

### Requirement: Current users have independent control endpoints

Service control endpoints SHALL distinguish current-user runtime identities even
when users choose the same service ID and share a system temporary directory.

#### Scenario: Same service identifier for two users

- **GIVEN** two current users with distinct home/user identities and the same service ID
- **WHEN** their control addresses are resolved
- **THEN** the addresses differ without requiring the operators to rename services

### Requirement: Idle control peers cannot indefinitely block shutdown

Closing the service control listener SHALL release accepted idle sockets before
awaiting listener closure. Normal stop requests SHALL retain their response-flush
behavior so the initiating client can observe the acknowledgement.

#### Scenario: Peer connects without sending a request

- **WHEN** service shutdown begins with an idle accepted control connection
- **THEN** control closure completes without waiting for the peer to send data
- **AND** managed-child shutdown can proceed

#### Scenario: Normal stop request

- **WHEN** a control client submits a valid stop request
- **THEN** its stop response remains observable while the control server closes

### Requirement: Graphiti service credentials stay out of process arguments

Graphiti service creation SHALL convey bearer and database-password values through
the supported private configuration/environment mechanism, not child-process
arguments. Nonsecret options SHALL retain their schema-owned meanings.

#### Scenario: Service with bearer and password-bearing database URL

- **WHEN** an operator creates the service with those credentials
- **THEN** inspecting its command arguments reveals neither secret value
- **AND** the managed process can still resolve its configured credentials
