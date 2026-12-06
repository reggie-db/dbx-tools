# Proposal

## Why

AppKit Mastra resolves `MastraAgentDefinition.tools(plugins)` during agent registration, before an authenticated request exists. Permission-sensitive MCP discovery, including Genie One, therefore cannot safely use that callback without either failing closed or accidentally discovering tools with a service principal.

## What Changes

- Add a separate owner-supported request-time tool resolver with trusted AppKit identity, Mastra request context, and the turn's cancellation signal. Keep static registration behavior unchanged.
- Compose the resolved tools into only that turn through the installed Mastra runtime's supported extension point. Do not mutate the shared agent or cache permission-dependent catalogs across turns.
- Own resource teardown on completion, cancellation, discovery failure, and client disconnection; expose actionable redacted diagnostics when authenticated tool discovery is unavailable.
- Cover HTTP streaming and programmatic agent entrypoints explicitly. Entrypoints without a trusted authenticated caller must not discover user-scoped tools.
- Document the consumer contract and a request-bound native MCP example. OAuth consent and required gateway grants remain deployment prerequisites, not consequences of tool registration.

## Capabilities

### New Capabilities

- `request-scoped-agent-tools`: Resolves and disposes authenticated tool catalogs per agent turn without leaking identity, credentials, catalogs, or sessions across callers.

### Modified Capabilities

None. Direct Genie presentation and outbound auth-proxy behavior are unchanged. The existing tunnel identity proposal supplies caller attribution but does not provide a request-time tool-registration lifecycle.

## Impact

- Primary owner: `packages/js/node/appkit-mastra/src/agents.ts`, `src/server.ts`, and the existing streaming/programmatic execution integration in `src/plugin.ts`, plus focused lifecycle/isolation tests and the package README.
- Reuse native AppKit identity, `@dbx-tools/auth`/`auth-fetch`, Mastra dynamic tools or per-turn toolsets as supported by the installed version, and `@mastra/mcp` session lifecycle. No copied auth middleware, application execution wrapper, or global MCP catalog.
- Lakespan currently leaves interactive Genie One unavailable at startup; its Python collection MCP flow is independent and does not need this runtime hook.
- Out of scope: implementation in this planning change, tunnel startup or watcher behavior, credential grants, source queries, Graphiti authorization, deployment, and an upstream package release.
