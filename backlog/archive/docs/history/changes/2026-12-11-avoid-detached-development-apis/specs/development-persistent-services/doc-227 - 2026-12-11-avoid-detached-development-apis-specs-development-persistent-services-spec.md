---
id: doc-227
title: >-
  2026-12-11-avoid-detached-development-apis -
  specs/development-persistent-services/spec
type: specification
created_date: '2026-12-11T22:45:48Z'
updated_date: '2026-12-11T22:59:02Z'
---
> Imported supporting material for [TASK-20](../../../../../../tasks/task-20%20-%202026-12-11-avoid-detached-development-apis.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## MODIFIED Requirements

### Requirement: Supervisor exit stops services after the backend

On exit, `dev:watch` SHALL stop the backend within its full graceful plus forced termination budget, then stop every started service in reverse start order with a bounded budget. A service whose start completes after shutdown begins SHALL be stopped. Development command services SHALL remain in the watcher's process group unless the caller explicitly opts into a detached lifecycle.

#### Scenario: Ctrl-C with running services

- **WHEN** the user stops `dev:watch`
- **THEN** the backend is stopped first and each service is stopped before the supervisor exits

#### Scenario: Repeated interrupt or shutdown deadline

- **WHEN** another interrupt arrives during shutdown or a shutdown deadline expires
- **THEN** core force-stops the watcher's current descendant processes, including explicitly detached descendants
- **AND** no new service kill contract or persisted PID registry is required

#### Scenario: Launcher dies

- **WHEN** the watcher's parent exits without sending a termination signal
- **THEN** the watcher detects parent loss and runs its ordinary shutdown path

#### Scenario: Abrupt watcher termination

- **WHEN** the watcher receives an uncatchable termination while it owns an attached command service
- **THEN** the service does not remain running after the launcher's process group is terminated
- **AND** no cleanup callback on the terminated watcher is assumed to run

#### Scenario: Shutdown overlaps startup or restart

- **WHEN** shutdown begins while service readiness, backend termination, or a port claim is pending
- **THEN** the pending backend termination is awaited and no replacement backend starts
- **AND** aborted command-service startup stops its process

Automatic next-start cleanup of persisted PIDs and daemon-owned resources are outside this contract. An isolated `SIGKILL` of only the watcher, without termination of its process group, cannot be assumed to run watcher cleanup; commands with independent subprocess trees require their own parent-loss guard.
