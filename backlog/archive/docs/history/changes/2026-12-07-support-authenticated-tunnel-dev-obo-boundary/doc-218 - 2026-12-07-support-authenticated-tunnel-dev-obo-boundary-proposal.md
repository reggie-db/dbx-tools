---
id: doc-218
title: 2026-12-07-support-authenticated-tunnel-dev-obo-boundary - proposal
type: other
created_date: '2026-12-11T22:45:42Z'
updated_date: '2026-12-11T22:59:00Z'
---
> Imported supporting material for [TASK-19](../../../../tasks/task-19%20-%202026-12-07-support-authenticated-tunnel-dev-obo-boundary.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

Native `@databricks/appkit` 0.106.0 rejects public tunnel Hosts in its development OBO middleware when a user profile is configured. This blocks downstream application routes and buffered gate routes; the supported `APPKIT_DEV_OBO=false` setting restores access but currently requires a consuming-application workaround.

## What Changes

- Coordinate native development OBO configuration in `@dbx-tools/tunnel` before AppKit starts its server when an in-process public tunnel is actually configured.
- Use native `APPKIT_DEV_OBO=false` as the supported compatibility path for AppKit versions without a request-scoped exclusion API. Explain that this process-wide choice also disables direct-loopback OBO emulation for that tunnel-enabled development process.
- Preserve existing native behavior when no public tunnel is configured and preserve an explicit `APPKIT_DEV_OBO=false`. Reject a conflicting explicit enablement with an actionable startup error rather than copying native middleware or silently weakening its loopback checks.
- Keep passwordless email authentication separate from Databricks OBO: public requests never acquire the developer's credential or an OBO caller scope from their tunnel email, and existing application identity-mode defaults remain unchanged.
- Add native-server integration coverage for login reachability, gate denials, verified email sessions, header stripping, and isolation from local developer credentials. Document the compatibility path and the upstream API needed for simultaneous loopback OBO and gated tunnel access.
- Align gate path matching with the native server's case-insensitive routing and reject unrecognized authorities on tunnel-enabled local ingress before asserted identity can reach application code.
- Expose request-bound verified tunnel identity through an owning public API, and preserve that authenticated caller when stamping agent context in development. An execution client's current-user email must not replace the caller's verified tunnel email.

## Capabilities

### New Capabilities

- `tunnel-development-identity`: Coordinates public development tunnel startup with native local OBO policy while preserving separate tunnel-session and Databricks identities.
- `tunnel-ingress-authorization`: Applies gate authorization consistently with server routing and prevents unknown local ingress authorities from carrying trusted-looking identity.
- `authenticated-agent-attribution`: Propagates request-bound authenticated callers to agent context without confusing caller identity with the Databricks execution principal.

### Modified Capabilities

None. The existing `auth-proxy` capability covers outbound credential injection and reverse-proxy routing; this change concerns native AppKit server startup and inbound tunnel sessions.

## Impact

- Primary implementation owners: `packages/js/node/tunnel/src/plugin.ts`, `src/interceptor.ts`, `src/gate.ts`, their existing tests, and `packages/js/node/tunnel/README.md`.
- Integration owners: `packages/js/node/appkit/src/appkit.ts` and its native lifecycle tests for pre-server coordination when required, and `packages/js/node/appkit-mastra/src/server.ts` for authenticated caller attribution. Native `@databricks/appkit` owns development OBO middleware and credential loading.
- No new credential resolver, forwarded-header trust policy, copied middleware, or dependency is proposed. A later native upstream extension may preserve loopback OBO on the shared listener without the process-wide compatibility setting.
- Out of scope: implementation in this planning change, application-specific observer authorization or namespace mapping, runtime environment edits, tunnel subdomain registration or uptime, releases, and commits.
