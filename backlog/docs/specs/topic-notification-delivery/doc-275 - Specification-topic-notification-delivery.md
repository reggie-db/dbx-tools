---
id: doc-275
title: Specification - topic-notification-delivery
type: specification
created_date: '2026-12-11T22:46:24Z'
updated_date: '2026-12-11T22:48:41Z'
---
# topic-notification-delivery Specification

## Purpose

Delivers PostgreSQL topic notifications without one failing subscriber
interrupting delivery to the remaining listeners.

## Requirements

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
