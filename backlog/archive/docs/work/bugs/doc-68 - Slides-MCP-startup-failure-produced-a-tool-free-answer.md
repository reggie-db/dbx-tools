---
id: doc-68
title: Slides MCP startup failure produced a tool-free answer
type: other
created_date: '2026-12-11T22:43:52Z'
updated_date: '2026-12-11T22:47:51Z'
---
> Imported supporting material for [TASK-84](../../../tasks/task-84%20-%20Slides-MCP-startup-failure-produced-a-tool-free-answer.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Slides MCP startup failure produced a tool-free answer

Status: chat/MCP startup fixed and deployed; a separate browser proxy-origin failure remains open.

## Deployed recurrence on December 9, 2026

Demo version `0.11.53`, deployment `01f1f40dd9931a34a5f1edf540dd2e2c`,
starts successfully but fails chat in the required Slides MCP readiness
processor. Logs show the published `v2026.12.8-dbx.20` archive downloading
and extracting before the sanitized service-unavailable error.

The exact archive reproduces `Executable not found in $PATH: "bun"` when
its preparation command is launched through the npm package's `bun.exe`
with no global Bun on `PATH`. The generated app command invoked that binary
directly; native Slides preparation invokes `bun install` from temporary
staging outside the application directory.

The Projen-owned application command now uses `bun run server/server.ts`.
Bun supplies the application's local executable directory on `PATH`, including
to lazily started services. A focused generated-command regression fails
before this correction and passes afterward without building the application
or contacting a package registry.

Deployment `01f1f4492d451304a8a953ce71452595` confirmed the launch repair:
the Linux app installed the native Slides package successfully. Startup then
failed before registering its credential consumer. Native AppKit guards reading
`app.lakebase` from a caller scope; the lazy broker lookup accessed that guarded
export before entering its service scope. The lookup now runs through the
existing `runAsServicePrincipal` owner. The managed native-plugin regression
reproduces the failure inside `runInCallerContext`, verifies successful
credential-consuming child startup after the correction, and checks that the
caller identity is preserved.

Deployment `01f1f44ac5691d23af8dbd1806bc4ff4` runs both corrections at version
`0.11.53`, without a new release or version bump. Databricks reports deployment
`SUCCEEDED`, application `RUNNING`, and compute `ACTIVE`. Its logs confirm lazy
Slides credential-consumer registration. Two simple chat turns completed,
followed by the original `summarize my kpis` prompt completing through Genie.
After a browser reload, the saved responses and Raw Events export remained
available. Native replay HEAD and GET returned 200; parsing the downloaded API
stream found 16 valid events, terminal `finish`, and `complete: true`.

A live failed-turn export check returned 404 from native replay availability,
then cleared its trigger spinner without starting a download. This failure
happens before the durable run is accepted; no replay exists to export.
Component coverage exercises both available replay and missing/failed
preflight responses. Raw-only unavailable exports now identify that state
through the trigger tooltip rather than opening an empty menu.

### Remaining public browser-route failure

A browser-origin POST to `/api/slides/decks` returns 403 with
`Same-origin requests only.` even though managed MCP startup succeeds. The
proxy compares `Origin` with the inbound `Host`; a front-door host rewrite is a
possible cause, but the actual forwarded header values have not been captured.
Do not remove the same-origin guard or trust arbitrary forwarded headers to
work around this. The required next check is the trusted front-door host
boundary, followed by a focused proxy regression and browser deck-list check.

The tunnel is running. Anonymous requests and requests carrying forged forwarded
identity/token headers both returned 401. Configuration and focused identity
tests confirm `auto` uses OBO only when a nonempty platform token exists,
otherwise the service principal, while preserving trusted caller attribution.
The browser tunnel opened at sign-in, so a full tunnel-session model turn has
not been verified.

## Evidence

- Deployed trace `tr-c48fe3be3b0fc3f515e2b3e5b10a54cd` failed in
  `mastra.agent.resolve_tools` with `Slides service unavailable`.
- The native durable runtime caught that tool-resolution failure and continued
  into the model with no tools. The resulting answer did not establish that
  slides lacked those operations.
- Read-only database inspection found that the app service principal could
  neither create in `public` nor access the local owner's
  `public.turboslide_blobs`. Slides initialized that table before listening.
  Child stderr was unavailable, so the exact deployed database exception was
  not observed.

## Local changes

- A native Mastra input processor resolves required MCP readiness before model
  execution, so durable turns fail rather than silently losing their catalog.
  Failed readiness and discovery remain retryable.
- AppKit's service-agnostic schema helper prepares dedicated storage from its
  existing storage writer roles, transactionally, before the slides consumer is
  authorized. Route registration precedes listening; schema preparation, token
  authorization, sidecar launch, and MCP readiness remain lazy.
- dbx-slides uses a stable dedicated schema and accepts the native
  `--postgres-schema` option. Existing owner data imports once without replacing
  destination data. No principal-specific schema or `public` fallback is used.

## Verification boundary

Regression coverage includes native durable failures and recovery, warm catalog
reuse, broker preparation ordering, restricted PostgreSQL roles, cross-role
tables and sequences, failed grants, and one-time import.

A real managed dbx-slides child against an isolated PostgreSQL database exposed
96 native tools. Both owner and service-principal launches discovered the tools,
executed `deck_list`, reused their warm catalog, and accessed shared storage.
No production grants, release, or deployment were changed for this verification.

The storage change spans dbx-slides and dbx-tools. The deployed
`v2026.12.8-dbx.20` service supplies the required native `--postgres-schema`
contract. The managed plugin does not fall back to an older server lacking it.
