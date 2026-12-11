---
id: doc-252
title: Specification - appkit-dev-loop
type: specification
created_date: '2026-12-11T22:46:06Z'
updated_date: '2026-12-11T22:48:36Z'
---
# appkit-dev-loop Specification

## Purpose

Defines how a locally running AppKit application reacts to source edits: which edits restart the backend, how deferred backend changes are reported and applied, what the browser shows about dev-loop state, and which startup work may delay the HTTP listener.

## Requirements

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

### Requirement: Development skill file caches survive backend restarts

During local development, workspace-skill path lists and cacheable filesystem read values SHALL be recoverable from project-scoped disk persistence after a backend restart, subject to the existing freshness and invalidation policy.

#### Scenario: Restart with a warm skill cache

- **GIVEN** a development app previously cached a valid skill path list and the filesystem reads needed to load those skills
- **WHEN** the backend restarts before those entries expire
- **THEN** the next request restores those values from local project cache without repeating the corresponding remote filesystem reads

#### Scenario: In-process search index after restart

- **GIVEN** skill file values are restored after a development restart
- **WHEN** the installed skill processor performs its first search in the new process
- **THEN** it may rebuild its process-local search index from the restored file values without claiming that the index itself was persisted

#### Scenario: Persisted entry is stale or missing

- **WHEN** a development skill cache entry is expired, invalidated, or absent
- **THEN** the owning loader reads the current source, returns a fresh value, and updates both the in-process and disk-backed cache levels

### Requirement: Development skill persistence preserves cache value types

Filesystem cache values written to disk SHALL use a validated versioned representation that restores binary file content, timestamps, directory entries, strings, and booleans to their portable filesystem types.

#### Scenario: Binary skill file survives restart

- **WHEN** a cached binary file value is written before a restart and restored afterward
- **THEN** the restored value is a byte array with the original bytes rather than a plain JSON object

#### Scenario: File stat survives restart

- **WHEN** cached file metadata containing timestamps is written before a restart and restored afterward
- **THEN** the restored timestamps are date values with the original instants rather than strings

#### Scenario: Persisted value is malformed

- **WHEN** a disk cache entry fails the persisted cache-value schema or version check
- **THEN** the entry is discarded and the owning loader retrieves the value from the source

### Requirement: Skill disk persistence is development-only and isolated

Skill filesystem values SHALL remain memory-only outside development, and development disk keys SHALL isolate projects and authorization scopes without storing credentials or reusable filesystem client objects.

#### Scenario: Production app starts

- **WHEN** an AppKit app starts outside development mode with the default files-cache configuration
- **THEN** workspace-skill cache values are retained only in process memory and no development skill cache is written to local disk

#### Scenario: Two authorization scopes share a development machine

- **WHEN** two users or workspaces resolve the same logical skill cache key
- **THEN** each scope reads only its own persisted value

#### Scenario: Backend source is retained

- **WHEN** the development cache persists skill filesystem values
- **THEN** it does not serialize access tokens, workspace clients, filesystem adapter instances, request context, or other live authorization objects

#### Scenario: Development cache persistence fails

- **WHEN** the local disk cache is unavailable or cannot serialize a value
- **THEN** skill discovery continues through the existing in-memory cache and source loader, and shutdown reports but does not hide a persistence flush failure

### Requirement: Watched backend remains bound to development lifecycle

`dev:watch` SHALL run its backend in the supervisor's process group by default. It SHALL retain bounded process-tree shutdown on restart and normal exit, without requiring the backend to be Bun or to opt into runtime-specific orphan handling.

#### Scenario: Normal source restart

- **WHEN** a watched backend source changes
- **THEN** the old backend and its descendant process tree stop before the replacement starts
- **AND** a healthy companion service remains running

#### Scenario: Launcher process group terminated

- **WHEN** the development launcher's process group is terminated without allowing watcher cleanup
- **THEN** its attached backend no longer serves the previous port

#### Scenario: Bun runtime available

- **WHEN** the backend is launched by Bun with an optional parent-loss guard
- **THEN** loss of only its direct parent can stop the backend without changing the requirements for Node or Python commands
