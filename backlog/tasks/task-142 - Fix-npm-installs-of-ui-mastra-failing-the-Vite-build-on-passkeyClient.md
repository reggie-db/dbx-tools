---
id: TASK-142
title: Fix npm installs of ui-mastra failing the Vite build on passkeyClient
status: Done
assignee:
  - '@opencode'
created_date: '2026-12-29T05:07:48Z'
updated_date: '2026-12-29T06:20:47Z'
labels:
  - frontend
dependencies: []
references:
  - packages/js/shared/auth/src/browser/client.ts
  - packages/js/shared/auth/package.json
  - packages/js/ui/mastra/src/react/mastra-chat.tsx
priority: high
type: bug
ordinal: 9000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
An app that installs `@dbx-tools/ui-mastra` 0.11.104 with npm and builds with Vite fails with MISSING_EXPORT: "passkeyClient" is not exported by "__vite-optional-peer-dep:@better-auth/passkey/client:@dbx-tools/shared-auth". Databricks Apps installs with npm when no npm lockfile is present, so the deploy fails even though the same app builds locally with Bun. Seen deploying racetrac-signal-lab on 2026-12-29.

Reproduced with npm 11.15.0 in an empty project containing only `@dbx-tools/ui-mastra` 0.11.104, react and react-dom 19.3.1 and rolldown-vite 7.1.14, importing `MastraAssistant` from `@dbx-tools/ui-mastra/react`. `npm ls` reports an invalid tree: `@better-auth/passkey` 1.7.6 needs exactly `@better-auth/utils` 0.4.2 and `better-call` 1.4.0, but npm places `@better-auth/core` 1.7.31, `@better-auth/utils` 0.5.3 and `better-call` 1.4.9 at the top level. Bun resolves 1.7.6, 0.4.2 and 1.4.0, which hides the problem. `@dbx-tools/shared-auth` declares the auth packages as optional peers but its browser entry imports them statically, and `mastra-chat.tsx` imports that entry for `getAuthStatus` alone. How the invalid tree leads Vite to use its optional-peer stub was not traced.

Adding `@better-auth/passkey`, `better-auth` and `@simplewebauthn/browser` as direct app dependencies is not enough: npm then stops with ERESOLVE. Workaround that builds: those three direct dependencies plus npm `overrides` pinning `@better-auth/core` 1.7.6, `@better-auth/utils` 0.4.2 and `better-call` 1.4.0.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 A project that installs only `@dbx-tools/ui-mastra`, React and Vite with npm builds a client importing `MastraAssistant`, without overrides or direct auth dependencies
- [x] #2 `npm ls` reports no invalid auth packages in that project
- [x] #3 An automated check covers an npm install and Vite build of the published packages
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Move session reads and logout to the shared-auth root, pin the sign-in peer set in the owning UI package, then build an isolated npm consumer against packed workspaces and validate its dependency tree.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Verified via packages/js/ui/mastra/test/npm-consumer.smoke.test.ts: packed @dbx-tools/ui-mastra and its workspace closure, served them through a local npm registry, ran npm install + npm ls --all (exit 0, zero problems) + vite build (4520 modules, built in 747ms) with only @dbx-tools/ui-mastra, react, react-dom, and vite. Also verified bun run compile, eslint, format:check, docs:check-source, docs:link-check, docs:check-readme-policy, python-node-bindings:check, bun-lockfile --check, version:check, and unit tests for shared-auth, ui, ui-mastra, appkit-tunnel, and demo.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Split plain-fetch session helpers (getAuthStatus, logout) to the @dbx-tools/shared-auth root, moved the React Router hook useChatThreadQuery to @dbx-tools/ui-mastra/router so optional peer react-router-dom is not imported by @dbx-tools/ui-mastra/react, dropped direct Better Auth deps from @dbx-tools/ui-mastra, pinned the transitive Better Auth peer set in @dbx-tools/ui and @react-email/render in @dbx-tools/shared-email-template so npm installs a valid tree, updated all callers and READMEs, and added packages/js/ui/mastra/test/npm-consumer.smoke.test.ts.
<!-- SECTION:FINAL_SUMMARY:END -->
