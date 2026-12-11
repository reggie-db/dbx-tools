---
id: doc-217
title: 2026-12-07-support-authenticated-tunnel-dev-obo-boundary - design
type: other
created_date: '2026-12-11T22:45:41Z'
updated_date: '2026-12-11T22:59:00Z'
---
> Imported supporting material for [TASK-19](../../../../tasks/task-19%20-%202026-12-07-support-authenticated-tunnel-dev-obo-boundary.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See `proposal.md` for the reported integration failure. Inspection of the current owner and installed native AppKit 0.106.0 establishes these boundaries:

- Native `node_modules/@databricks/appkit/dist/plugins/server/dev-obo-middleware.js` enables emulation in development when `DATABRICKS_TOKEN` or `DATABRICKS_CONFIG_PROFILE` is present, unless `APPKIT_DEV_OBO` is exactly `false`. Without an already forwarded token, it rejects every request that fails its socket, loopback Host/port, Origin, and fetch-site checks. Credential loading remains native-owned.
- Native `dist/plugins/server/index.js` installs that middleware during `ServerPlugin.start()` before buffered plugin routes and server extensions. `@dbx-tools/appkit` invokes its interceptors before calling native `createApp`; gate setup also precedes deferred server startup.
- Current `packages/js/node/tunnel/src/plugin.ts` preferentially mounts the gate directly on the deferred server's Express application. Those directly mounted login handlers can precede native middleware. This does not protect downstream routes from a later native local-OBO rejection: a verified tunnel email supplies no access token. The reported login rejection therefore requires regression coverage for both the direct mount and buffered fallback rather than an assertion that all current mount orders behave identically.
- `tunnel/src/interceptor.ts` resolves public transports and immediately schedules their initialization. It currently performs no native OBO coordination and does not require server readiness before exposing the target port.
- `tunnel/src/gate.ts` checks `path.startsWith("/api/")` case-sensitively and returns `pass` for unknown Hosts before applying the header policy. Native Express routing is case-insensitive by default. Existing gate tests assert pass-through for ordinary local requests but do not cover the complete native-server trust boundary.
- `appkit-mastra/src/server.ts` initially accepts attributed email, then replaces it with `currentUser.me()` data in development service-principal context. That can replace the authenticated tunnel caller with the execution client's developer or service-principal identity. Client request context is already cleared through the owner before trusted keys are stamped; retain that protection.
- Existing `auth-proxy` specifications govern outbound credential injection. They are not the owner of these inbound native-server, session-proof, and agent-attribution behaviors.

The hostname-resolution question and remote subdomain-registration failure are operationally separate. Neither changing `localhost` to `127.0.0.1` nor changing native OBO policy resolves an edge service reporting an occupied subdomain.

## Goals / Non-Goals

**Goals:**

- Restore authenticated public development access through supported native configuration before the native middleware is constructed.
- Maintain an explicit distinction between caller authentication, Databricks execution credentials, and application/private-namespace authorization.
- Keep gate decisions and proof creation in their owning tunnel package; supply a public request-bound proof instead of application copies of gate logic.
- Prove behavior through the real native server and Express route handling, with fixture credentials and session storage rather than live workspace calls.

**Non-Goals:**

- Add developer tokens to public requests, convert email login into OBO, change default identity modes, or enable service-principal fallback for OBO-required operations.
- Modify third-party generated output, duplicate native OBO middleware, or make agent/browser payloads authoritative identity sources.
- Implement application-specific graph/collection grants or shared namespaces, change tunnel registrations, launch clients, or deploy this plan.

## Decisions

### 1. Configure the native owner before server startup

Use the public `APPKIT_DEV_OBO=false` control for the currently installed native version. The authenticated gate's resolved configuration is the authority that establishes whether public domains are protected; transport configuration alone is insufficient. Perform compatibility preparation in the gate's setup phase, or through the existing `@dbx-tools/appkit` pre-native-boot orchestration if startup ordering requires it. Do not add a second credential injector or relax the native loopback predicate.

Automatic coordination applies only to a configured authenticated public development gate when native emulation would otherwise activate. An explicit `false` is retained. A present conflicting enablement fails before public exposure and names the disablement setting and its direct-loopback consequence. An absent usable public gate or an explicitly insecure gate does not silently receive authenticated-mode coordination. Do not change production identity policy.

The current environment control is process-wide. Snapshot and restore any owner-applied temporary environment override after native middleware construction or boot failure, and prevent overlapping in-process boots from observing one another's temporary policy. If the existing native lifecycle cannot provide a safe restore boundary, fail with instructions to set the native option explicitly; do not introduce an unsafe process-global fallback. This keeps subsequent untunneled boots from inheriting an accidental disablement.

Prefer an upstream native per-server setting or trusted request-scoped exclusion when it becomes public. Such an exclusion must skip developer credential loading for public traffic while allowing the owning gate to authenticate it. It must never expand the native local credential predicate. Until then, simultaneous native loopback emulation and a gated public listener require separate processes or the documented process-wide disablement.

**Alternatives rejected:** set `NODE_ENV=production` and lose development behavior; rewrite the public Host to loopback; pre-inject a developer-shaped access token to bypass native checks; copy native middleware; use `server.extend()` after the native middleware is already mounted.

### 2. Expose transports only after the guarded server is ready

Keep configuration validation and policy preparation in startup paths whose errors propagate. Existing interceptor lifecycle subscribers log errors rather than propagating them, so they cannot be the sole fail-closed validation boundary. Start the resolved Portr/FRP auxiliaries on the existing native `server:ready` lifecycle after gate setup succeeds. Preserve non-blocking transport installation and the existing shutdown cleanup. An incomplete or failed application boot must not expose an unrelated or previously bound target listener.

**Alternative rejected:** continue starting clients before the owning gate is known to be configured and rely on native development OBO's incidental 403 as public authentication.

### 3. Keep one gate decision path with explicit ingress classification

Update the existing `gateRequest` path classification to follow native server routing semantics, including mixed-case API paths and equivalent configured protected prefixes. Share the owner's route normalization with its gate adapters; test the real Express route that would execute, not just the classifier in isolation.

Distinguish the in-process local listener from the CLI proxy and deployed platform paths through explicit owning adapter configuration. On a tunnel-enabled local listener, allow only a configured public authority through its gate or a genuine same-origin loopback authority/port through the existing local path. Deny unknown authorities before application execution; a forwarded host never establishes the original authority. Retain native trusted platform behavior for deployed applications without treating arbitrary public claims as platform ingress. Preserve the existing protected-header stripping policy rather than creating another allowlist.

**Alternatives rejected:** set Express case-sensitive routing globally and change every consuming route; silently classify unknown Hosts as authenticated platform callers; infer trusted ingress from `x-forwarded-email`, access-token shape, or forwarded-host values.

### 4. Publish request-bound proof from the owning gate

Extend the owning public `AuthGateApi` with a typed in-process authenticated-request accessor. The gate records successful session verification against the original Node request before stripping its cookie. Store that proof in an owner-private request-keyed weak collection; do not serialize a reusable proof token or expose a method that consumers can use to assert an arbitrary email.

The proof identifies the verified email, tunnel authentication source, and protected authority. It supplies no Databricks access token and grants no graph or namespace permission. Requests that never passed the owning session check return no proof, even if their headers claim an allowed email. Existing `isProtectedHost` and `session` remain the native host/session owners; applications should not need to reconstruct a removed cookie for ordinary identity propagation.

If request proof must cross into an agent turn, a server adapter reads the accessor and stamps only owner-controlled trusted context. Browser-provided request-context keys remain cleared before this stamp. Keep the in-process type with its owner; introduce a shared serialized schema only if a genuine transport boundary requires it.

### 5. Preserve caller attribution independently of execution principal

In `appkit-mastra/src/server.ts`, consume authenticated caller evidence before development fallback identity discovery. A verified tunnel caller retains its own email and caller-scoped resource/memory/cache identity even when the ambient Databricks client belongs to the application or developer. Restrict `currentUser.me()` fallback to cases with no trusted caller and do not turn that fallback into private-tool authentication evidence.

Keep genuine native OBO identity authoritative when native OBO is present. Retain current `user`, `service-principal`, and `auto` execution policies and the default `user` requirement. A private graph tool must distinguish authenticated caller evidence from authorization for a graph namespace. Email verification alone cannot grant a shared namespace or cause an OBO-only operation to borrow a developer credential.

**Alternative rejected:** prefer the execution client's current user in all development contexts or trust arbitrary forwarded email merely because it reached an agent endpoint.

## Risks / Trade-offs

- [Process-wide native option disables local OBO for the tunnel-enabled process] -> Document it in the owning README; use separate processes when both behaviors are required; prefer a future native per-server API.
- [Temporary environment changes affect overlapping boots] -> Preserve and restore the prior setting and reject or coordinate overlapping boots through the owner; fall back to actionable explicit configuration if native lifecycle guarantees are insufficient.
- [Gate mounted before native middleware hides the bug in unit tests] -> Exercise native server startup, direct mounting, buffered fallback, and downstream protected application routes.
- [Unknown-Host tightening changes local development callers] -> Preserve exact loopback authority/port behavior and existing deployed platform ingress; reject only unrecognized local-listener authorities with an actionable response.
- [Caller attribution correction changes memory/cache keys previously stamped as the developer] -> Do not reassign old private state by guessed email; new authenticated calls use the verified caller and existing ownership rules.
- [Proof accidentally becomes authorization or OBO capability] -> Test denied private namespaces, missing evidence, client-payload spoofing, and OBO-required failure without a user credential.

## Migration Plan

1. Implement and test the owner startup, ingress, request-proof, and attribution changes without changing application identity-mode defaults.
2. Document the native compatibility setting, conflict behavior, direct-loopback consequence, and upstream per-server limitation in owning package READMEs. Keep the existing explicit `APPKIT_DEV_OBO=false` workaround valid throughout rollout.
3. Release only after native-server and owner regression coverage passes. Consumers adopt the published owner version and use the public authenticated-request accessor; no application-local middleware copy is required.
4. Roll back by restoring the preceding owner version while retaining the documented explicit native disablement for authenticated public development. Do not restore developer credential injection into tunnel requests or migrate private state between callers.
