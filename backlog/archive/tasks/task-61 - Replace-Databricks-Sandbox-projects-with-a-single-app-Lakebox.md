---
id: TASK-61
title: Replace Databricks Sandbox projects with a single app Lakebox
status: Done
assignee: []
created_date: '2026-12-11T22:46:53Z'
updated_date: '2026-12-11T22:55:48Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/documents/enhancements/doc-43 -
    Replace-Databricks-Sandbox-projects-with-a-single-app-Lakebox.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was already archived. Done preserves its recorded historical disposition.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Add Projen projects for `lakebox`, `shared-lakebox`, `appkit-lakebox`, and `ui-lakebox`.
- [x] #2 Move low-level transport files into `lakebox` without behavior changes.
- [x] #3 Move browser schemas and UI to Lakebox package names.
- [x] #4 Update the example app and every in-repo consumer.
- [x] #5 Remove old package directories and compatibility exports.
- [x] #6 Synthesize twice and verify the second run is clean.
- [x] #7 Replace machine assignments with a persistent generated-ID registry and one-time adoption of the deterministic legacy name.
- [x] #8 Remove OBO workspace-client attempts and fallback policy.
- [x] #9 Serialize lazy create/start and enforce one exact managed Lakebox.
- [x] #10 Replace machine lists and selectors with one optional Lakebox summary.
- [x] #11 Remove Lakebase ownership tables and migrations. AppKit's persistent cache stores only the generated Lakebox ID and last-known service definitions; the service-principal pool supplies the cross-replica advisory lock. Plugin startup deletes legacy per-user `dbx-<adjective>-<animal>-<nonce>` Lakeboxes that are not the managed app Lakebox and drops the legacy `dbx_tools_databricks_sandbox*` schemas.
- [x] #12 Add shared FNV-1a identity hashing and port derivation.
- [x] #13 Add package-owned persistent user-home bootstrap.
- [x] #14 Route every authenticated request through its derived user namespace.
- [x] #15 Remove persisted owner, path, and port mappings.
- [x] #16 Preserve fail-closed HTTP and WebSocket authorization.
- [x] #17 Replace projects and mise lifecycle with persisted service definitions.
- [x] #18 Add idempotent create/start/stop/remove and bounded logs.
- [x] #19 Restore saved services after Lakebox start without failing the Lakebox when one service enters error.
- [x] #20 Implement user terminal and desktop through internal crun services.
- [x] #21 Update skills to create services and remove project/task instructions.
- [x] #22 Add running-only metrics emitter, REST snapshot, and SSE stream.
- [x] #23 Add compact status, service, terminal, desktop, and metrics components.
- [x] #24 Cover loading, empty, running, stopped, and service-error states.
- [x] #25 Defer keyboard and narrow-viewport checks as optional follow-up validation.
- [x] #26 Verify routed HTTP and WebSocket behavior.
- [x] #27 Add `test/cli.ts` with an explicit `--user` identity.
- [x] #28 Support list, ensure, start, stop, exec, service, terminal, desktop, metrics, and cleanup commands without credential injection.
- [x] #29 Resolve and pass the explicit `FEVM-REGGIE-PIERCE-AWS` profile for live validation.
- [x] #30 Validate two arbitrary users concurrently in one Lakebox.
- [x] #31 Validate stop/start persistence, deterministic routes and ports, terminal, desktop, crun service recovery, idle stop, and metrics redaction.
- [x] #32 Delete disposable Lakeboxes created by tests.
<!-- AC:END -->
