# @dbx-tools/appkit-mastra

Host Mastra agents and workflows in a Databricks App with AppKit
authentication, streaming routes, memory, Genie tools, and model selection.

## Quick start

```ts
import { server } from "@databricks/appkit";
import { createApp } from "@dbx-tools/appkit";
import { agents, mastra } from "@dbx-tools/appkit-mastra";

const analyst = agents.createAgent({
  instructions: "Answer questions and use tools when needed.",
});

await createApp({ plugins: [server(), mastra({ agents: { analyst } })] });
```

Add AppKit Lakebase, Genie, Analytics, Files, or other plugins when the agent
needs durable threads or workspace tools.

Slow, blocking workspace skill discovery appears in the chat activity stream
before the first model token. Cached loads and background catalog refreshes stay
silent; discovery updates are separate from tool calls and reasoning.

## Choose the runtime

Use this package when the application already uses Mastra or needs Mastra
workflows, MCP, memory, storage, or its tool ecosystem. Use native AppKit Agents
for an AppKit-only agent surface. Use direct Genie when one Genie space owns the
conversation and no supervising agent is required.

The [AppKit and Mastra guide](../../../../docs/appkit-mastra.md) covers agent
registration, workflows, memory, skills, Genie, charts, feedback, MCP, routes,
and configuration.

## Reference

- [Generated API reference](https://docs.dbx.tools/api/appkit-mastra/)
- [React client package](../../ui/mastra)
- [Browser-safe contracts](../../shared/mastra)
