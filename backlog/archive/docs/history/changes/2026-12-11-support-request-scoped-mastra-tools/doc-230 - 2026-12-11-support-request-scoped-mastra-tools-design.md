---
id: doc-230
title: 2026-12-11-support-request-scoped-mastra-tools - design
type: other
created_date: '2026-12-11T22:45:50Z'
updated_date: '2026-12-11T22:59:03Z'
---
> Imported supporting material for [TASK-21](../../../../tasks/task-21%20-%202026-12-11-support-request-scoped-mastra-tools.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See `proposal.md` for motivation. Installed `@mastra/core` types `AgentConfig.tools` as a `DynamicArgument` and resolves it through `Agent.listTools({ requestContext })` during normal execution. AppKit-Mastra already passes the active request context through HTTP and programmatic calls and already uses native dynamic arguments for models, instructions, workspaces, and Code Mode.

`tools(plugins)` is intentionally a one-time setup callback because the sibling-plugin index exists during plugin registration. AppKit toolkits normally have a stable definition catalog; each tool invocation dispatches through the owning plugin with the active execution context, preserving OBO authentication and telemetry.

## Goals / Non-Goals

**Goals:** Expose Mastra's existing dynamic-tools contract through the plugin-aware setup surface and compose it with ambient tools and Code Mode.

**Non-Goals:** No new trusted-identity contract, request runner, disposal protocol, MCP client wrapper, permission cache, service-principal fallback, or diagnostic taxonomy.

## Decisions

### Keep plugin setup and request resolution as two native stages

Keep invoking `tools(plugins)` exactly once. Expand its return type so the callback may return either a tool record or the same dynamic tools value accepted by `AgentConfig.tools`. A returned resolver receives Mastra's native `{ requestContext, mastra, user }` arguments when Mastra resolves tools.

This avoids the ambiguous alternative of treating the `tools` field itself as both the existing plugin callback and a native dynamic resolver. It also avoids a second dbx-tools request abstraction.

### Compose, do not wrap, native tools

When the setup result is static, retain the current static merge. When it is dynamic, pass one composed dynamic resolver to `Agent` that resolves the caller's tools and merges the applicable ambient tools. The shared agent and setup result remain immutable.

Code Mode receives the resolved tool record for the current request. Tool Search continues to use Mastra's resolved tools. Static approval-gated tools keep the existing startup storage check; request-resolved tools retain Mastra's native approval behavior and consumers remain responsible for configuring required storage.

### Leave transport and resource lifecycle with their owners

The resolver returns tools only. Tool execution already receives request context and an abort signal. MCP transport authentication and connection cleanup remain with `@mastra/mcp` or the consumer that creates the client. AppKit-Mastra does not invent a disposer contract that Mastra's tools API does not own.

For stable remote definitions, consumers should create lazy tools whose execution uses request-aware authentication. If tool definitions themselves vary by caller, the consumer may perform discovery inside the dynamic resolver and must own that client's lifecycle.

## Risks / Trade-offs

- A dynamic resolver may run whenever Mastra needs the tool list, not exactly once for an entire multi-step turn → document it as request-time resolution and keep resolvers side-effect-safe.
- Dynamic approval-gated tools cannot be inspected by the existing startup storage check → preserve native behavior and document the storage prerequisite instead of adding eager discovery.
- Request-time remote discovery can add latency → prefer stable lazy catalogs when permission filtering does not change definitions.

## Migration Plan

1. Expand the plugin-aware tools type and compose its dynamic result through the existing agent construction path.
2. Verify setup-once behavior, request isolation, static compatibility, and Code Mode visibility with focused tests.
3. Document consumer usage and MCP ownership boundaries. Consumers opt in by returning a resolver from their existing `tools(plugins)` callback.
4. Roll back by returning a static tool record again; no stored state or compatibility shim is involved.
