---
id: doc-161
title: >-
  2026-12-06-audit-repository-ownership-and-quality -
  specs/lakebox-client-polling/spec
type: specification
created_date: '2026-12-11T22:45:00Z'
updated_date: '2026-12-11T22:58:44Z'
---
> Imported supporting material for [TASK-11](../../../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Keeps Lakebox polling state bound to the currently selected client and
prevents an obsolete request from committing its result after cleanup.

## ADDED Requirements

### Requirement: Polling results belong to the current client lifecycle

The Lakebox status hook SHALL cancel pending status work when its client changes,
it is disabled, or it unmounts. A pending request from an old lifecycle SHALL NOT
prevent the new client from refreshing or overwrite its state. Disabled/client
changes SHALL reset state that belongs to the old client.

#### Scenario: Client switches with an outstanding request

- **GIVEN** client A has a pending status request
- **WHEN** the hook switches to client B and A resolves later
- **THEN** B refreshes without waiting for A
- **AND** A's completion cannot replace B's summary or error/loading state

#### Scenario: Disable or unmount

- **WHEN** the hook is disabled or unmounted during a status request
- **THEN** its request signal is aborted and a later response cannot commit stale status
