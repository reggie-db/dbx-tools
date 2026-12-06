# Proposal

## Why

`dev:watch` restarts the AppKit backend on server-file changes, and the authenticated development tunnel runs inside that backend (`tunnelInterceptor`). Every backend restart therefore stops the Portr client, releases the public hostname, and registers it again. That churn produces stuck states:

- A replacement client can race the previous registration and keep retrying on "hostname in use".
- The Portr liveness probe treats `X-Portr-Error-Reason: local-server-not-online` (the client's own answer while the backend is down) as a dead tunnel, so a slow or crashed backend causes the healthy client to be killed and re-registered.
- `dev:watch` exits after a 2-second shutdown race while the backend's process-tree cleanup can take about 4 seconds, and a port that does not free in time leaves the supervisor idle with no backend and no retry.

Some development processes, such as the tunnel client or a local database, should live for the whole development session rather than for one backend instance.

## What Changes

- Add an in-process `DevService` contract to `@dbx-tools/core`: a named service started once with the supervisor context (cwd, pinned backend port, abort signal) that resolves to a handle with optional environment exports and `stop()`. Add `commandDevService()` for plain command-backed services such as a database.
- Add a `--watch-service <module>[#export]` option (environment `DEV_WATCH_SERVICE`) to `dev:watch`, following the existing `--watch-include` pattern. The supervisor resolves each module from its working directory, starts the services before the first backend start, merges their exported environment into every backend start, keeps them across restarts, and stops them after the backend on exit.
- While any service is running, the supervisor pins the AppKit listen port: it waits for the previous backend's port instead of moving to another one. Port claim failures retry instead of leaving the supervisor idle.
- Align the final shutdown deadline with the backend's graceful plus forced termination budget, then stop services with their own bounded budget.
- Add `tunnelDevService` to `@dbx-tools/tunnel`. It starts the configured Portr and/or FRP clients against the pinned port and exports `TUNNEL_CLIENT_EXTERNAL=true`, which makes `tunnelInterceptor` skip launching its own clients. The auth gate stays in the backend.
- Treat `local-server-not-online` as a registered tunnel in `probePortrPublicUrl`, and stop the Portr child from inheriting the supervisor's interactive stdin.
- The root demo defaults `DEV_WATCH_SERVICE` to `@dbx-tools/tunnel#tunnelDevService`; an explicit value, including empty, overrides it.
- Reuse core process-tree termination for repeated interrupts and shutdown deadlines, including detached descendants. Watcher parent loss enters the same shutdown path. Do not add a separate kill method to service handles or persist PIDs for next-start cleanup.

## Capabilities

### New Capabilities

- `development-persistent-services`: Supervisor-owned development services that outlive backend restarts, including the authenticated tunnel client.

### Modified Capabilities

None.

## Impact

- Owner areas: `packages/js/node/core/src/dev-service.ts` (new), `projen/tasks/dev-watch.ts`, `projen/src/dev-watch*.ts`, `packages/js/node/tunnel/src/{interceptor,portr,dev-service}.ts`, `scripts/run-demo.ts`, their tests, the tunnel and projen READMEs, and `AGENTS.md`'s demo paragraph.
- Relation to pending changes: `fix-native-dev-tunnel-restart-lifecycle` listed a persistent tunnel as a non-goal and proposed awaiting full shutdown on each restart. This change takes the persistent direction for `dev:watch`; that change's registration-state and raw `bun --watch` findings remain valid for the in-process interceptor path. `support-authenticated-tunnel-dev-obo-boundary` is unaffected because the gate and identity handling stay in the backend.
- Sessions: the gate's signing key is still resolved by the backend. Sessions survive backend restarts only with a persistent cache or `TUNNEL_AUTH_JWT_SECRET`, as before.
