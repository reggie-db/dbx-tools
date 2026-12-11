---
id: doc-231
title: 2026-12-11-support-request-scoped-mastra-tools - proposal
type: other
created_date: '2026-12-11T22:45:51Z'
updated_date: '2026-12-11T22:59:03Z'
---
> Imported supporting material for [TASK-21](../../../../tasks/task-21%20-%202026-12-11-support-request-scoped-mastra-tools.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

`@dbx-tools/appkit-mastra` already builds agents once and Mastra already resolves dynamic agent tools with the active request context. The remaining gap is that the plugin-aware `tools(plugins)` setup callback can return only a static tool record, so consumers cannot combine AppKit toolkits with Mastra's native request-time tool resolver without bypassing the owning API.

## What Changes

- Allow `tools(plugins)` to return either a static tool record or Mastra's native dynamic tools value.
- Compose ambient and AppKit toolkit tools with request-resolved tools without mutating the shared agent or introducing a second request lifecycle.
- Preserve static tools, approval behavior, tool search, Code Mode, and existing HTTP and programmatic request-context propagation.
- Document the native pattern and the distinction between request-aware tool execution/authentication and genuinely request-filtered remote catalog discovery.

## Capabilities

### New Capabilities

- `request-scoped-agent-tools`: Plugin-aware agent definitions can opt into Mastra-native request-time tool resolution while retaining existing static tools.

### Modified Capabilities

None.

## Impact

- Primary owner: `packages/js/node/appkit-mastra/src/agents.ts`, focused tests, and the AppKit-Mastra guide.
- Reuses `AgentConfig.tools` / `Agent.listTools({ requestContext })` from installed `@mastra/core`; no custom resolver lifecycle, runner, cache, auth middleware, disposer, or diagnostics surface.
- AppKit toolkits retain their static catalog and request-aware `executeAgentTool` dispatch. Stable MCP catalogs should use lazy tools and request-aware transport authentication; catalogs whose definitions vary by caller still require consumer-owned request-time discovery.
