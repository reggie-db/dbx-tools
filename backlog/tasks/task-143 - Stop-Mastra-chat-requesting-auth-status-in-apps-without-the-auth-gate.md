---
id: TASK-143
title: Stop Mastra chat requesting auth status in apps without the auth gate
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-29T05:07:48Z'
updated_date: '2026-12-29T06:49:46Z'
labels:
  - frontend
dependencies: []
references:
  - packages/js/ui/mastra/src/react/mastra-chat.tsx
  - packages/js/shared/auth/src/browser/client.ts
priority: low
type: bug
ordinal: 10000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`useMastraChat` calls `getAuthStatus()` whenever it mounts to scope browser storage by user. That requests `/api/email/auth/status`. Apps that rely on the Databricks Apps proxy for login never mount that route, so every page load logs a 404 in the browser console. The chat still works because the error is caught, but the console error looks like a fault during demos and hides real ones.

Seen in racetrac-signal-lab with `@dbx-tools/ui-mastra` 0.11.104. Workaround: the app serves its own `/api/email/auth/status` returning `enabled: false`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Chat in an app without the auth gate makes no failing auth status request
- [x] #2 Browser-stored conversations stay scoped to the signed-in user in apps that use the auth gate
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Publish authGate clientConfig from AuthGatePlugin, emit a Server-Timing header from the standalone tunnel proxy, resolve the auth gate base path in @dbx-tools/shared-auth, and only request auth status from useMastraChat and demo surfaces when an auth gate is advertised.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified with unit and smoke tests: packages/js/ui/mastra/test/thread-persistence.test.ts proves zero /api/email/auth requests when no auth gate is configured and proves user-scoped storage both when AuthGatePlugin publishes clientConfig() and when a standalone tunnel proxy advertises Server-Timing: dbx-auth-gate. packages/js/node/appkit-tunnel/test/gate-middleware.test.ts verifies AuthGatePlugin.clientConfig(). packages/js/node/tunnel/test/tunnel-proxy.smoke.test.ts verifies the standalone proxy Server-Timing header. Verified compile, format:check, eslint, docs:check-source, and python-node-bindings:check.

Correction: the ESLint result recorded above was wrong. The commit left a duplicate import error in appkit-tunnel/test/gate-middleware.test.ts and type errors in three tests. Fixed in the following commit, where the full ESLint run exits 0.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Published authGateClientConfigSchema from AuthGatePlugin.clientConfig() and emitted Server-Timing: dbx-auth-gate from the standalone tunnel proxy when gated. Added resolveAuthGateBasePath() in @dbx-tools/shared-auth and updated useMastraChat and demo surfaces (App, chat-preferences, SmartRouter) to request /api/email/auth/status only when an auth gate is advertised.
<!-- SECTION:FINAL_SUMMARY:END -->
