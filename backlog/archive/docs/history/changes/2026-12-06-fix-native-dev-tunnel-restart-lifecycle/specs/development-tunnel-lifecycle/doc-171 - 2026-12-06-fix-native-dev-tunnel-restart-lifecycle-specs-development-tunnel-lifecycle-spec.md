---
id: doc-171
title: >-
  2026-12-06-fix-native-dev-tunnel-restart-lifecycle -
  specs/development-tunnel-lifecycle/spec
type: specification
created_date: '2026-12-11T22:45:08Z'
updated_date: '2026-12-11T22:58:47Z'
---
> Imported supporting material for [TASK-12](../../../../../../tasks/task-12%20-%202026-12-06-fix-native-dev-tunnel-restart-lifecycle.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Defines exclusive ownership, shutdown, and public-hostname recovery for authenticated development tunnels when the backend reloads or stops.

## ADDED Requirements

### Requirement: Backend replacement preserves exclusive tunnel ownership

The supported development reload workflow SHALL stop the previous backend and its tunnel clients before starting a replacement that can claim the same configured public hostname. At most one locally owned tunnel client for that hostname SHALL run at a time.

#### Scenario: Backend source edit

- **GIVEN** a running backend with a registered development tunnel
- **WHEN** a backend source edit triggers a supported reload
- **THEN** the previous backend and its tunnel client are stopped before the replacement client starts
- **AND** the replacement uses the same configured public hostname without manual process cleanup

#### Scenario: Repeated restart requests

- **WHEN** several restart requests arrive while shutdown is in progress
- **THEN** the workflow serializes ownership changes and starts no overlapping tunnel clients

### Requirement: Shutdown completion is bounded and observable

Stopping development SHALL cancel tunnel retries and complete client termination within the configured shutdown deadlines. Cleanup SHALL NOT depend on awaiting asynchronous work from a process-exit callback. A forced termination or unresolved cleanup SHALL be reported rather than silently treated as success.

#### Scenario: Client ignores graceful termination

- **WHEN** the active client does not exit during the graceful shutdown deadline
- **THEN** the owning supervisor applies its forced termination policy
- **AND** no replacement claims exclusive local ownership while the previous client is still alive

#### Scenario: Client initialization finishes after stop

- **WHEN** a pending tunnel initializer resolves after shutdown has started
- **THEN** its client is stopped and no retry or replacement is scheduled from the old runtime

### Requirement: Registration recovery is distinct from listener readiness

The development workflow SHALL report public tunnel readiness only after registration and routing to the current backend are verified. A healthy local listener alone SHALL NOT imply a healthy public tunnel. Transient stale-registration conflicts SHALL be retried without manual cleanup or concurrent local clients.

#### Scenario: Remote registration outlives the previous client

- **GIVEN** the previous local client has exited but the remote service temporarily reports the hostname in use
- **WHEN** the replacement attempts registration
- **THEN** the workflow reports registration pending or retrying and retries under its bounded backoff policy
- **AND** public readiness is reported only when the configured hostname reaches the current backend

#### Scenario: Persistent registration conflict

- **WHEN** registration remains unavailable or belongs to an unowned runtime
- **THEN** the workflow reports the public hostname and registration failure state
- **AND** it does not claim public readiness, kill unowned processes, or change the configured hostname automatically

### Requirement: Reload recovery preserves authentication

Public requests after a reload SHALL pass through the same authentication gate and caller-identity boundary as requests before the reload. Registration recovery SHALL NOT disable authentication or expose a temporary unauthenticated route.

#### Scenario: Anonymous and authenticated requests after recovery

- **WHEN** the configured public hostname recovers after a backend reload
- **THEN** anonymous protected requests remain denied
- **AND** a valid supported session can reach the replacement backend under the configured identity policy

### Requirement: Frontend updates preserve the active tunnel

Client-only edits handled by the supported development workflow SHALL keep the backend, active tunnel client, and public hostname registration running.

#### Scenario: Client component edit

- **WHEN** a developer saves a client-only component that the backend does not import
- **THEN** the browser update applies without replacing the backend or tunnel client
- **AND** the public hostname continues reaching the same backend instance
