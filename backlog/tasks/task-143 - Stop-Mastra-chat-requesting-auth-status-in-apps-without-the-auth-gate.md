---
id: TASK-143
title: Stop Mastra chat requesting auth status in apps without the auth gate
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-29T05:07:48Z'
updated_date: '2026-12-29T05:57:51Z'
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
- [ ] #1 Chat in an app without the auth gate makes no failing auth status request
- [ ] #2 Browser-stored conversations stay scoped to the signed-in user in apps that use the auth gate
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->
