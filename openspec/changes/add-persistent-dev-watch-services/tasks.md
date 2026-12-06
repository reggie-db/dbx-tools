# Tasks

## 1. Contract

- [x] 1.1 Add `DevService`, `DevServiceContext`, `DevServiceHandle`, and `commandDevService()` to `packages/js/node/core/src/dev-service.ts` with unit tests for readiness, environment export, not-configured, and stop.

## 2. Supervisor

- [x] 2.1 Add `--watch-service` / `DEV_WATCH_SERVICE` to `DevWatchOptionsSchema` and a resolver for `<module>[#export]` with tests.
- [x] 2.2 Start services before the first backend start, merge their environment into every backend start, and stop them after the backend on exit.
- [x] 2.3 Pin the AppKit port while services run and retry port claims instead of idling.
- [x] 2.4 Align the final shutdown deadline with the backend termination budget and add a bounded service stop budget.
- [x] 2.5 Add a loop test proving a service survives backend restarts and is stopped on exit.

## 3. Tunnel

- [x] 3.1 Share one client starter between `tunnelInterceptor` and new `tunnelDevService`; export `TUNNEL_CLIENT_EXTERNAL=true` when a client starts and skip interceptor clients when set.
- [x] 3.2 Treat `local-server-not-online` as healthy in `probePortrPublicUrl`; stop inheriting stdin in `startPortr`.
- [x] 3.3 Tests for the handoff flag, the dev service not-configured path, and the probe reasons.

## 4. Wiring and docs

- [x] 4.1 Default `DEV_WATCH_SERVICE` to `@dbx-tools/tunnel#tunnelDevService` in `scripts/run-demo.ts`; an explicit value, including empty, overrides it.
- [x] 4.2 Update `AGENTS.md` demo paragraph, `projen/README.md` dev:watch section, and `packages/js/node/tunnel/README.md`.
- [x] 4.3 Regenerate barrels and CLI docs through their owners; run focused tests, lint, and typecheck.

## 5. Shutdown review

- [x] 5.1 Reuse core process snapshots and termination for forced descendant cleanup; add a cancellable parent-exit observer without a service kill API or stale-PID registry.
- [x] 5.2 Route repeated interrupts, shutdown deadlines, and launcher loss through cleanup; retain in-flight backend stops and prevent backend startup after shutdown.
- [x] 5.3 Cancel command-service readiness safely and cover nested processes, repeated interrupts, pending startup/restart, parent loss, and normal service persistence with focused tests.
- [x] 5.4 Update shutdown limits in operational docs, regenerate exports, and run focused lint, format, typecheck, and documentation checks.
