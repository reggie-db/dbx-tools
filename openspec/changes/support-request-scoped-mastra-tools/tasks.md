# Tasks

## 1. Public request-tool contract

- [ ] 1.1 Add the separate typed request-tool resolver to the owning agent definition and exports; verify public type fixtures accept trusted context, cancellation, and cleanup without changing the existing static callback.
- [ ] 1.2 Document static versus request resolution, unsupported unauthenticated callers, and a native MCP cleanup example in the package README; typecheck the example against the exported API.
- [ ] 1.3 Add registration tests proving request resolvers are not invoked during startup and static-only agents behave unchanged; run the focused agent registration suite.

## 2. Native execution and resource lifecycle

- [ ] 2.1 Compose request tools once per turn through native Mastra execution options without mutating shared agents; verify HTTP and programmatic tests expose only the current turn's tools.
- [ ] 2.2 Bind trusted AppKit context rather than client identity fields and reject unauthenticated discovery; verify spoofed context and missing-caller tests make zero remote discovery calls.
- [ ] 2.3 Connect completion, cancellation, disconnect, and discovery-error cleanup to the execution owner; verify fake MCP sessions close exactly once, including partial discovery and retry cases.
- [ ] 2.4 Preserve existing approval/collision behavior and inspectable tool-search/code-mode behavior for request tools; verify regression tests do not globally retain a resolved catalog.
- [ ] 2.5 Add redacted unavailable/denied/empty/discovery-failed diagnostics using existing owners; verify sentinel tokens and session secrets never appear in captured logs or responses and document the observable states.

## 3. Cross-caller verification and consumer handoff

- [ ] 3.1 Run concurrent callers and same-caller changed-permission turns through the normal streaming path; assert catalogs, tool execution, resources, and errors never cross turns.
- [ ] 3.2 Run focused AppKit Mastra tests, package typecheck, and the repository's scoped review; record any existing unrelated failures without altering their files.
- [ ] 3.3 Deliver a consumer migration checklist covering the released package version, request-time opt-in, cancellation, gateway consent/grants, and fail-closed rollback; verify it does not equate tunnel email with Databricks delegation.

## Workflow follow-up

- Review the plan before implementation. This proposal makes no runtime changes.
- Release through the normal dbx-tools workflow only after implementation and review, then coordinate consumer adoption separately.
