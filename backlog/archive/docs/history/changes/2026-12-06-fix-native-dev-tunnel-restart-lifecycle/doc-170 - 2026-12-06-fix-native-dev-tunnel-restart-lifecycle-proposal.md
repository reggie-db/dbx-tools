---
id: doc-170
title: 2026-12-06-fix-native-dev-tunnel-restart-lifecycle - proposal
type: other
created_date: '2026-12-11T22:45:07Z'
updated_date: '2026-12-11T22:58:46Z'
---
> Imported supporting material for [TASK-12](../../../../tasks/task-12%20-%202026-12-06-fix-native-dev-tunnel-restart-lifecycle.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Final disposition: superseded on December 6, 2026

The persistent standalone tunnel architecture replaces this proposal's
backend-owned registration workflow. `dbx tunnel serve` owns the gate, loopback
proxies, and one Portr supervisor independently of backend processes. Restarting
an upstream no longer requires releasing and reacquiring its public hostname.
The shipped contract is `backlog/docs/specs/persistent-port-tunnels/doc-266 - Specification-persistent-port-tunnels.md`.

Archive this proposal without syncing its delta requirements. Its unchecked
tasks are not implementation or verification claims. Generic watcher shutdown
and frontend reload work are covered by the completed
`add-persistent-dev-watch-services` and `split-appkit-dev-reload` changes.

The optional `@dbx-tools/appkit-tunnel` interceptor remains supported, but this
closeout does not certify asynchronous cleanup under raw `bun --watch`, verified
routing to a replacement backend, or the proposed live restart smoke. Generated
AppKit `dev` tasks still use raw Bun watch. Use standalone tunnel ownership to
keep registration independent of that lifecycle. Adapter identity, native OBO,
ingress authorization, and late-initializer shutdown review remain separate in
`support-authenticated-tunnel-dev-obo-boundary`; they are not fixed merely by
moving tunnel ownership outside the watcher.

The original proposal and task list below are retained as historical planning.

## Why

A local development source reload can leave a previous Portr client or remote registration active while the replacement backend starts another client for the same public hostname. The installed owner stack schedules asynchronous tunnel cleanup from signals and process exit, but Bun's in-place watch reload does not await those promises; an ordinary backend save must not require manual tunnel cleanup.

## What Changes

- Make the supported generated development command use one owning restart supervisor that awaits the old backend's process-tree shutdown before starting its replacement, rather than nesting an in-place Bun watcher under another watcher.
- Keep process termination in `@dbx-tools/core`, tunnel client ownership and registration recovery in `@dbx-tools/tunnel`, and generated command/restart orchestration in `@dbx-tools/projen`. Reuse their public lifecycle APIs instead of application-local signal wrappers.
- Treat asynchronous `exit` handlers as best-effort diagnostics, not a cleanup guarantee. Account for shutdown deadlines, initializers that resolve during shutdown, repeated stops, and cancellation of client retries.
- Recover the configured public hostname deterministically after a restart: do not advertise tunnel readiness before registration succeeds, retry transient stale-registration conflicts without launching overlapping local clients, and distinguish unresolved registration from listener health.
- Add a real file-change restart smoke test and focused deterministic lifecycle tests. Verify both public reachability and unchanged authentication enforcement after recovery.

## Capabilities

### New Capabilities

- `development-tunnel-lifecycle`: Preserves exclusive tunnel-client ownership, bounded shutdown, and authenticated public-hostname recovery across supported development backend reloads.

### Modified Capabilities

None. `projen-configuration` covers configuration ownership, and `auth-proxy` covers outbound credentials; neither specifies development tunnel registration. This change complements the pending `split-appkit-dev-reload` change's bounded-backend shutdown behavior without replacing its HMR or pause requirements.

## Impact

- Owner areas: `projen/src/appkit-workspace.ts`, `projen/tasks/dev-watch.ts`, `projen/test/dev-watch-loop.test.ts`, `packages/js/node/tunnel/src/interceptor.ts`, `src/supervisor.ts`, `src/portr.ts`, their tests, and `packages/js/node/core/src/exec.ts` only if a verified public lifecycle gap remains.
- Native constraints: installed Bun 1.4.4 and `@databricks/appkit` 0.106.0 shutdown behavior. No copied Bun/AppKit watcher, middleware, or lifecycle implementation; no dependency is proposed.
- Keep `support-authenticated-tunnel-dev-obo-boundary` independent. It owns inbound identity and explicitly excludes uptime; this change must not weaken its gate or OBO boundary.
- Planning only: no production changes, consumer source/config edits, process restarts, credential changes, releases, or commits. The observed remote registration delay is not attributed to `localhost` or another address without separate transport evidence.
