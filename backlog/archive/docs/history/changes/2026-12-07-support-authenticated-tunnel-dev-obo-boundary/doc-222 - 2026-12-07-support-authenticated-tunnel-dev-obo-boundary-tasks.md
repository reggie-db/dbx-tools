---
id: doc-222
title: 2026-12-07-support-authenticated-tunnel-dev-obo-boundary - tasks
type: other
created_date: '2026-12-11T22:45:44Z'
updated_date: '2026-12-11T22:59:01Z'
---
> Imported supporting material for [TASK-19](../../../../tasks/task-19%20-%202026-12-07-support-authenticated-tunnel-dev-obo-boundary.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

## 1. Native development OBO coordination

- [ ] 1.1 Add a regression using the actual installed native server, a fixture developer credential loader, and the owning gate; verify the current public-Host failure for downstream protected routes and cover both direct gate mounting and buffered gate registration without live workspace calls.
- [ ] 1.2 Prepare the supported native development OBO setting from resolved authenticated gate configuration before native middleware construction; verify native-server tests cover unset policy, explicit disablement, conflicting enablement, token-based development configuration, absent profiles, and untunneled startup.
- [ ] 1.3 Preserve and restore owner-applied environment changes around the native startup snapshot, including failed and sequential boots; verify no untunneled boot inherits accidental disablement, and reject overlapping boots if the owner cannot coordinate them safely.
- [ ] 1.4 Defer resolved tunnel auxiliary startup to the existing native server-ready event while keeping installation non-blocking and shutdown cleanup intact; verify `tunnel/test/interceptor.test.ts` covers successful boot, failed gate setup, delayed installation, and shutdown before initialization completes.
- [ ] 1.5 Document the supported native flag, explicit conflict error, direct-loopback consequence, and upstream per-server API limitation in `packages/js/node/tunnel/README.md`; verify the documented configuration matches the owner regression fixtures and run the repository documentation link check.

## 2. Ingress classification and route authorization

- [ ] 2.1 Update the owning gate's protected-path classification to match actual native Express routing; verify real Express requests to lowercase, uppercase, mixed-case, and equivalent trailing-slash API and configured gate-prefix routes cannot execute without a valid session.
- [ ] 2.2 Add explicit adapter-owned local ingress classification and reject unknown authorities before application identity or credential-backed tools are trusted; verify unknown Host, duplicate or malformed authority, forwarded-host impersonation, forged forwarded identity, and valid loopback authority/port cases in the owning gate tests.
- [ ] 2.3 Preserve the existing single inbound header policy and distinguish the CLI proxy and deployed platform ingress from the in-process local listener; verify recognized tunnel traffic strips claimed access tokens and identity while existing native platform and direct-local regression cases remain valid.
- [ ] 2.4 Update the tunnel README's ingress and protected-path behavior to match the changed contract; verify its examples against the new native-server fixtures and run the repository documentation link check.

## 3. Request-bound authentication evidence

- [ ] 3.1 Add a typed authenticated-request accessor to the owning public `AuthGateApi`, recording native session verification against the exact request before session-cookie stripping; verify it returns the authenticated email after stripping and no proof for unverified requests.
- [ ] 3.2 Add owner tests for expired or malformed sessions, copied proof claims, sibling requests, header mutation, and client request-context spoofing; verify no caller can create evidence or acquire a developer access token through the accessor.
- [ ] 3.3 Document the accessor's request lifetime, trust source, and separation from OBO or namespace authorization in the owning README and regenerate public exports through the existing generator; verify generated-artifact freshness and the documented type against its owner tests.

## 4. Authenticated agent caller attribution

- [ ] 4.1 Integrate owner-verified request identity into Mastra's trusted server context without accepting browser-controlled trusted keys; verify agent-context tests distinguish valid tunnel proof, absent proof, forged forwarded email, and client request-context identity fields.
- [ ] 4.2 Prevent the development service-principal `currentUser.me()` fallback in `appkit-mastra/src/server.ts` from replacing authenticated caller email or caller-scoped identity; verify two tunnel callers remain separate in memory/resource, cache, and trace attribution while the execution client remains unchanged.
- [ ] 4.3 Preserve native OBO precedence, existing identity-mode defaults, and private-tool denial without trusted ownership evidence; verify a verified email cannot borrow developer OBO, access an unauthorized private namespace, or make an OBO-only operation use a service-principal fallback.
- [ ] 4.4 Document authenticated caller evidence versus execution identity in the owning AppKit/Mastra package documentation, including the absence of automatic private-namespace grants; verify examples against context tests and run the documentation link check.

## 5. Cross-owner integration checks

- [ ] 5.1 Run focused tunnel, native AppKit lifecycle, and Mastra identity/context tests with deterministic local fixtures; verify the full public-login, valid-session, mixed-case route, unknown-Host, and differing developer/caller scenario matrix passes without a live Databricks call or tunnel launch.
- [ ] 5.2 Run the affected-package compile, export freshness, and documentation checks plus `backlog/docs validate support-authenticated-tunnel-dev-obo-boundary --strict`; verify all changed contracts and recorded scenarios pass before requesting implementation review.

## Workflow follow-up

- Obtain explicit authorization before implementation, a release, a commit, or an upstream issue submission outside this local OpenSpec change.
- Archive only after the owner implementation and its review are complete; this planning change does not claim that the current tunnel-registration failure is fixed.
