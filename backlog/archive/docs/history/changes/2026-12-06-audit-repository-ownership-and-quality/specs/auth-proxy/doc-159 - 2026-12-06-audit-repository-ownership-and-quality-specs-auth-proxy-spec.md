---
id: doc-159
title: 2026-12-06-audit-repository-ownership-and-quality - specs/auth-proxy/spec
type: specification
created_date: '2026-12-11T22:44:59Z'
updated_date: '2026-12-11T22:58:43Z'
---
> Imported supporting material for [TASK-11](../../../../../../tasks/task-11%20-%202026-12-06-audit-repository-ownership-and-quality.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## ADDED Requirements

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
