# Spec Delta

## Purpose

Defines development services that the `dev:watch` supervisor starts once and keeps across backend restarts, including the authenticated tunnel client.

## ADDED Requirements

### Requirement: Selected services outlive backend restarts

`dev:watch` SHALL start each service selected with `--watch-service` or `DEV_WATCH_SERVICE` once, before the first backend start, and SHALL NOT stop or restart it when the backend restarts.

#### Scenario: Backend source edit

- **GIVEN** `dev:watch` running a backend with a started service
- **WHEN** a server-graph file change restarts the backend
- **THEN** the service process keeps its identity across the restart
- **AND** the replacement backend receives the service's exported environment

#### Scenario: Service not configured

- **WHEN** a selected service resolves that it is not configured
- **THEN** the backend starts without its environment and the supervisor continues

#### Scenario: Service fails to start

- **WHEN** a selected service throws during start
- **THEN** the failure is logged, no environment from it is exported, and the backend still starts

### Requirement: Supervisor exit stops services after the backend

On exit, `dev:watch` SHALL stop the backend within its full graceful plus forced termination budget, then stop every started service in reverse start order with a bounded budget. A service whose start completes after shutdown begins SHALL be stopped.

#### Scenario: Ctrl-C with running services

- **WHEN** the user stops `dev:watch`
- **THEN** the backend is stopped first and each service is stopped before the supervisor exits

#### Scenario: Repeated interrupt or shutdown deadline

- **WHEN** another interrupt arrives during shutdown or a shutdown deadline expires
- **THEN** core force-stops the watcher's current descendant processes, including detached descendants
- **AND** no new service kill contract or persisted PID registry is required

#### Scenario: Launcher dies

- **WHEN** the watcher's parent exits without sending a termination signal
- **THEN** the watcher detects parent loss and runs its ordinary shutdown path

#### Scenario: Shutdown overlaps startup or restart

- **WHEN** shutdown begins while service readiness, backend termination, or a port claim is pending
- **THEN** the pending backend termination is awaited and no replacement backend starts
- **AND** aborted command-service startup stops its process

Direct `SIGKILL` of the watcher cannot execute cleanup. Automatic next-start
cleanup of persisted PIDs and daemon-owned resources are outside this contract.

### Requirement: Backend port is stable while services run

While any service is running, `dev:watch` SHALL restart an AppKit backend on the same listen port and SHALL retry, with a logged reason, rather than move the port or stop restarting when the port is not yet free.

#### Scenario: Previous backend holds the port

- **WHEN** the previous backend's port is still bound after the release timeout
- **THEN** the supervisor logs that it is waiting and retries on the same port

### Requirement: Tunnel client is owned by one process

When `tunnelDevService` started a tunnel client, the backend's `tunnelInterceptor` SHALL NOT start another client for the same configuration, and the auth gate SHALL continue to run in the backend.

#### Scenario: Demo with tunnel configured

- **GIVEN** `PORTR_TOKEN` and `TUNNEL_PUBLIC_DOMAIN` set
- **WHEN** `bun run demo` starts and the backend restarts several times
- **THEN** exactly one Portr client runs for the session and the hostname is registered once

### Requirement: A down backend does not restart a registered tunnel

The Portr liveness probe SHALL treat `X-Portr-Error-Reason: local-server-not-online` as a registered tunnel and SHALL treat `unregistered-subdomain`, `connection-lost`, or any other Portr error as unhealthy.

#### Scenario: Backend restarting during a probe

- **WHEN** the probe runs while the backend is not listening
- **THEN** the Portr client is not restarted
