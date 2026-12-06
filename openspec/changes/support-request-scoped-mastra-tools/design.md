# Design

## Context

See `proposal.md` for motivation. The current `MastraToolsFn` accepts only a plugin map; `buildAgents` awaits it before constructing a shared agent. Native Mastra request context already exists during model selection and execution, but the public AppKit definition has no authenticated tool-resolution or disposal hook. `server.ts` owns trusted identity stamping; incoming application context is not itself trusted identity.

The existing `support-authenticated-tunnel-dev-obo-boundary` proposal concerns tunnel attribution, not Databricks credential delegation. An email-gated tunnel session alone cannot authorize Genie One. The existing watcher proposals also do not address this lifecycle.

## Goals / Non-Goals

**Goals:** Introduce one owning public request-tool lifecycle and integrate it into the normal execution path, retaining native authorization and existing static tool behavior.

**Non-Goals:** No consumer-side execution wrapper, eager discovery at startup, automatic credential fallback, persisted credential-bearing catalogs, or implicit enablement based on tunnel identity.

## Decisions

### Separate static registration from request resolution

Add an optional `requestTools` definition field rather than overloading `tools(plugins)` with optional identity. Its resolver receives the existing plugin map, trusted AppKit execution context, Mastra request context, and a turn-bound abort signal, and returns tools plus an optional asynchronous disposer. Behavioral interfaces stay plain TypeScript; any diagnostics crossing HTTP use the existing schema owners.

This avoids a dangerous API where the same function sometimes runs authenticated and sometimes does not. Native AppKit remains the authority for caller and execution identity; client-provided request-context fields are not credentials.

### Use native per-turn composition

Use the installed Mastra dynamic-tools/per-turn toolsets extension, preserving the shared agent definition. Bind it at the authenticated execution boundary, including stream and internal calls; do not implement a parallel agent runner. Resolve once per turn, not per model step. A caller without trusted Databricks context gets no authenticated tools, while authorized static tools remain available.

Before rollout, the focused integration must prove that tool-search/code-mode discovery, approval-gated tools, and metadata rendering cannot retain request catalogs globally. Keep native collision/approval semantics; do not silently overwrite tool identifiers. An unsupported native lifecycle is a release blocker, not permission to introduce an application wrapper.

### Dispose through the owning execution lifecycle

Connect request cancellation, response disconnect, normal finish, and errors to a single idempotent cleanup operation. Native MCP clients own their sessions; the resolver must register cleanup as resources are created so partial discovery also closes them. A new turn receives a fresh catalog/session. Do not memoize rejected discovery or share permission caches across turns.

### Diagnose unavailability without weakening authorization

Differentiate unauthenticated, denied, cancelled, discovery-failed, and available-empty states. Use existing redacted logging/tracing and tool error surfaces. Never log raw context, credentials, header maps, or MCP session secrets. Gateway scope configuration, deployed consent, and workspace-specific grants must be verified separately.

## Risks / Trade-offs

- Per-turn discovery adds latency → accept correctness over a permission cache; measure discovery separately from model latency.
- Aborted streams can bypass a normal model finish callback → attach cleanup to the owning request lifecycle and test partial discovery/disconnect.
- Dynamic tools may interact with code mode or approval routing → require end-to-end isolation and approval regression tests before exposing the API.
- Programmatic invocations can lack trusted callers → fail closed for request tools rather than borrowing the process credential.

## Migration Plan

1. Add the owner API and native lifecycle integration with fake MCP/identity isolation tests.
2. Retain static consumer behavior and document unsupported caller contexts.
3. Release through the normal dbx-tools workflow after validation. Move Lakespan discovery into `requestTools` only after that released contract is installed and required gateway consent/grants are verified.
4. Roll back by removing consumer opt-in; request tools become unavailable without enabling a startup/SP fallback.
