---
id: doc-63
title: AppKit startup times out against an idle Lakebase endpoint
type: other
created_date: '2026-12-11T22:43:49Z'
updated_date: '2026-12-11T22:47:50Z'
---
> Imported supporting material for [TASK-80](../../../tasks/task-80%20-%20AppKit-startup-times-out-against-an-idle-Lakebase-endpoint.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

---
status: investigating
created: 2026-12-04
severity: medium
specs: []
decisions: []
---

# AppKit startup times out against an idle Lakebase endpoint

## Outcome

Open. The failure is isolated to Lakebase connection establishment; package
linking, workspace authentication, endpoint discovery, TCP, and TLS all
complete successfully.

## Symptom

A local AppKit application that registers `lakebase()` cannot start when its
configured Lakebase Autoscaling endpoint reports `current_state: IDLE`. The
pool waits about 20 seconds and fails with `Connection terminated due to
connection timeout`, so the HTTP server never binds and even a trivial chat
request cannot be tested.

The endpoint continues to report `pending_state: ACTIVE` after repeated
connection attempts. A direct PostgreSQL connection with a freshly generated
database credential also times out after 60 seconds.

## Reproduction

1. Configure an AppKit application with a valid Lakebase Autoscaling endpoint
   that currently reports `IDLE`.
2. Register the native `lakebase()` plugin and start the application through
   `@dbx-tools/appkit` `createApp()`.
3. Observe that dbx-tools resolves and logs the endpoint, host, database, user,
   port, and TLS mode.
4. Wait for AppKit plugin initialization.
5. Observe a `pg-pool` connection timeout before the HTTP server binds.
6. Generate a fresh credential with
   `databricks postgres generate-database-credential` and connect to the same
   host with `psql ... connect_timeout=60`; observe the same timeout.

## Evidence

- Consumer: `/Users/reggie.pierce/Projects/lakespan`
- dbx-tools: local checkout at version `0.11.19`
- Endpoint resource:
  `projects/value-ontology-racetrac/branches/production/endpoints/primary`
- Endpoint status remained `current_state: IDLE`, `pending_state: ACTIVE`,
  `disabled: false` across repeated attempts.
- The branch reported `current_state: READY`.
- The configured database role exists with `LAKEBASE_OAUTH_V1`, and a database
  credential was generated successfully.
- TCP port 5432 accepted connections.
- PostgreSQL STARTTLS completed with TLS 1.3 and certificate verification OK.
- Both the direct endpoint host and read/write pooled host timed out after TLS.
- Local application failure:

  ```text
  error: Connection terminated due to connection timeout
    at pg-pool/index.js:45:11
  error: Connection terminated unexpectedly
    at @databricks/lakebase/node_modules/pg/lib/client.js:177:77
  ```

- Repeated application starts produced the same result. The consumer now exits
  the failed dev pair and restores temporary local package links correctly, so
  no stale process or dependency state is involved.

## Root cause

Not confirmed. The evidence rules out package resolution, endpoint discovery,
basic network reachability, TLS negotiation, a missing user role, and failure
to generate a database credential.

Current hypotheses:

1. The Lakebase endpoint is stuck while transitioning from `IDLE` to `ACTIVE`.
2. The native AppKit pool's connection timeout is shorter than a valid idle
   endpoint wake-up and the dbx-tools wrapper needs a bounded readiness/retry
   policy before provisioning or plugin initialization.
3. A platform-side network or endpoint condition accepts TLS but never advances
   to PostgreSQL authentication; in that case dbx-tools should surface endpoint
   state and a more actionable error instead of only the generic pool timeout.

## Fix

Pending diagnosis. Do not add an application-specific retry until the owning
boundary is confirmed. If ordinary idle wake-up can exceed the native pool
timeout, implement the retry/readiness behavior in `@dbx-tools/appkit` or the
native AppKit owner and retain cancellation and a hard startup budget. If the
endpoint is unhealthy, preserve fail-fast startup but include endpoint state
and the failed phase in the error.

## Verification

- Start from an endpoint that is confirmed `IDLE`.
- Verify the application reaches its HTTP health endpoint within the documented
  startup budget without manual endpoint intervention.
- Verify an actually unhealthy endpoint still fails within the hard budget and
  reports endpoint state plus the failed connection phase.
- Verify cancellation stops readiness polling and closes any partial pool.
- Run a local `say hello` chat after startup and record server-ready and
  first-text timings.
