---
id: doc-176
title: 2026-12-06-split-appkit-dev-reload - specs/appkit-dev-loop/spec
type: specification
created_date: '2026-12-11T22:45:11Z'
updated_date: '2026-12-11T22:58:48Z'
---
> Imported supporting material for [TASK-13](../../../../../../tasks/task-13%20-%202026-12-06-split-appkit-dev-reload.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Defines how a locally running AppKit application reacts to source edits: which edits restart the backend, how deferred backend changes are reported and applied, what the browser shows about dev-loop state, and which startup work may delay the HTTP listener.

## ADDED Requirements

### Requirement: Frontend edits do not restart the backend

The dev watcher SHALL restart the backend only when a changed file is part of the backend's module graph. A file reachable only from the browser entry, including application client sources and workspace UI packages, SHALL be delivered through Vite HMR without stopping the backend process.

#### Scenario: Client component edit

- **WHEN** a developer saves a change to a file under the application's `client/` directory that the server does not import
- **THEN** the browser receives the HMR update and the backend process, its sidecars, and its tunnel keep running

#### Scenario: Workspace UI package edit

- **WHEN** a developer saves a change to a workspace UI package consumed only by the client
- **THEN** the browser receives the HMR update and no backend restart is scheduled

#### Scenario: Shared module imported by the server

- **WHEN** a developer saves a change to a module imported by both the server and the client
- **THEN** the browser receives the HMR update and a backend restart is scheduled

### Requirement: Server edits restart promptly

A change to a file in the backend's module graph SHALL trigger a restart after a quiet period of at most one second from the last related change. The quiet period SHALL remain configurable.

#### Scenario: Single server edit

- **WHEN** a developer saves one server file and makes no further edits
- **THEN** the old backend begins shutdown within one second of the save

#### Scenario: Burst of edits

- **WHEN** several server files are saved within the quiet period
- **THEN** exactly one restart occurs after the last save

### Requirement: Dev-server output does not trigger restarts

Files written by the running dev server or its build plugins, such as generated type declarations, SHALL NOT schedule a backend restart.

#### Scenario: Type generation on boot

- **WHEN** the backend starts and AppKit rewrites its generated type declaration files
- **THEN** the watcher schedules no restart as a result

### Requirement: Paused backend reload

The dev watcher SHALL offer a mode in which backend restarts are held while frontend HMR stays live. In this mode the watcher SHALL record pending backend changes, report them in the terminal and in the browser, and apply them only on an explicit request from the terminal restart key or the browser notice.

#### Scenario: Backend change while paused

- **WHEN** paused mode is active and a developer saves a server file
- **THEN** the backend keeps running, the terminal lists the pending file, and the browser shows that backend changes are pending

#### Scenario: Applying pending changes

- **WHEN** backend changes are pending and the developer presses the restart key or activates the browser notice
- **THEN** one backend restart runs and the pending state clears once the new backend is ready

#### Scenario: Frontend change while paused

- **WHEN** paused mode is active and a developer saves a client-only file
- **THEN** the HMR update applies and the pending-backend state is unchanged

### Requirement: Dev-loop state is visible in the browser

During local development the browser SHALL show the dev-loop state without requiring the terminal: frontend update applied, backend changes pending, backend restarting, and backend ready. The indicator SHALL NOT render in production builds and SHALL NOT cover application controls.

#### Scenario: Frontend update confirmation

- **WHEN** an HMR update applies
- **THEN** the browser briefly indicates which module updated

#### Scenario: Backend restart

- **WHEN** the backend restarts
- **THEN** the browser indicates the restart before the connection drops and indicates readiness after reconnecting

### Requirement: Bounded restart shutdown

A restart SHALL stop the old backend process tree within the configured termination deadlines regardless of in-flight dev-server work such as dependency optimization, document ingest, or index provisioning. Work that cannot finish within the deadline SHALL be cancelled rather than awaited.

#### Scenario: Restart after the page has loaded

- **WHEN** a restart is requested after the browser has finished loading the application
- **THEN** the old backend exits within the graceful termination deadline without a forced kill

#### Scenario: Restart during dependency optimization

- **WHEN** a restart is requested while Vite dependency discovery is still in progress
- **THEN** the old backend process tree is gone within the combined graceful and forced termination deadlines

#### Scenario: Restart during background provisioning

- **WHEN** a restart is requested while a background search index provision or document ingest is running
- **THEN** that work is cancelled and does not extend shutdown

### Requirement: Non-critical startup does not delay the listener

Backend startup SHALL open the HTTP listener without waiting for work that requests do not need to be served, including search document ingest of unchanged documents. Deferred work SHALL report completion or failure in the log, and features that depend on it SHALL report not-ready instead of failing silently.

#### Scenario: Unchanged demo documents

- **WHEN** the backend starts and the configured demo documents match what was previously ingested
- **THEN** no document writes are issued and the listener opens without waiting on ingest

#### Scenario: Deferred work still running

- **WHEN** a request reaches a feature whose deferred startup work has not finished
- **THEN** the response reports that the feature is not ready yet

### Requirement: Exclusive and stable development ports

The dev watcher SHALL assign AppKit listen and Vite HMR ports unused on loopback and IPv4/IPv6 wildcard addresses. Restarts SHALL reuse released ports. If a bounded wait expires without persistent services running, the watcher SHALL choose free ports and report the change; with persistent services running, it SHALL follow `development-persistent-services` port pinning.

#### Scenario: Another server holds the port on a wildcard address

- **WHEN** another process listens on `0.0.0.0:8000` and the demo starts with its default port 8000 on host `127.0.0.1`
- **THEN** the demo listens on a different free port and the two servers never share a port

#### Scenario: Two AppKit apps run at once

- **WHEN** two supervised AppKit apps run on the same machine
- **THEN** each app's browser receives HMR updates only from its own Vite server

#### Scenario: Restart keeps the URL

- **WHEN** a backend restarts and the previous process releases its ports within the wait
- **THEN** the new backend listens on the same port as before

#### Scenario: Previous backend holds its port without persistent services

- **WHEN** the previous backend has not released its listen port within the wait and no persistent service pins that port
- **THEN** the new backend starts on another free port and the terminal states the old and new ports
