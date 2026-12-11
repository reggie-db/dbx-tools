---
id: doc-165
title: >-
  2026-12-06-audit-repository-ownership-and-quality -
  specs/topic-notification-delivery/spec
type: specification
created_date: '2026-12-11T22:45:03Z'
updated_date: '2026-12-11T22:58:45Z'
---
> Imported supporting material for [TASK-11](../../../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Delivers PostgreSQL topic notifications without one failing subscriber
interrupting delivery to the remaining listeners.

## ADDED Requirements

### Requirement: Subscriber failures cannot interrupt other subscribers

PostgreSQL topic notification delivery SHALL route synchronous throws and
asynchronous rejections to the configured error sink without escaping the
notification emitter or preventing other registered listeners from running.

#### Scenario: Synchronous throwing listener

- **GIVEN** two subscribers and a first subscriber that throws synchronously
- **WHEN** a valid topic notification arrives
- **THEN** the second subscriber still receives it and the error sink receives the failure
- **AND** notification emission does not throw to its caller

#### Scenario: Rejecting asynchronous listener

- **WHEN** a subscriber returns a rejected promise
- **THEN** the error sink receives that rejection without suppressing another subscriber
