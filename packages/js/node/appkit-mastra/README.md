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

During local development, validated skill-path lists and reads beneath skill
roots use AppKit's project-scoped disk cache so a backend restart can avoid
repeating remote filesystem ingestion. Authorization scopes remain isolated,
entries retain the normal 15-minute hard TTL and five-minute refresh policy,
and filesystem mutations invalidate matching live entries. Production remains
memory-only by default.

Mastra's skill search index is still process-local. After a restart it rebuilds
from restored skill files; only the remote filesystem reads are persisted. To
force a cold reload, remove the project's `appkit-files` dbx-tools cache file.

## Choose the runtime

Use this package when the application already uses Mastra or needs Mastra
workflows, MCP, memory, storage, or its tool ecosystem. Use native AppKit Agents
for an AppKit-only agent surface. Use direct Genie when one Genie space owns the
conversation and no supervising agent is required.

The [AppKit and Mastra guide](../../../../docs/appkit-mastra.md) covers agent
registration, workflows, memory, skills, Genie, charts, feedback, MCP, routes,
and configuration. Its [request-resolved tools](../../../../docs/appkit-mastra.md#request-resolved-tools)
section shows how the one-time `tools(plugins)` setup callback can return
Mastra's native request-context resolver without adding another request
lifecycle.

Genie One is opt-in with `genieOne: "auto"` or `true`; the default is `false`.
Its [streaming tools](../../../../docs/appkit-mastra.md#genie-one) provide
request-scoped OBO access, progress commentary, source citations, and recovery
by response ID alongside the existing Genie space tools.

## Tool routing

Code Mode is optional and is intended for computation and multi-tool data
orchestration. A single tool call must use the direct tool, not a TypeScript
wrapper. Independent calls also stay direct unless code-side transformation is
needed.

When Code Mode enables deferred tool discovery, Mastra's native tool-search
processor advertises the available names and short descriptions before a search.
Native `load_tool` accepts exact names, so a known capability does not need a
keyword-search round trip. Full schemas remain deferred until explicitly loaded;
search suggestions never load unrelated schemas automatically. Exact catalog
names can load a known tool even when broad keyword search ranks unrelated
actions above it; a search result page is not the complete capability list.
Searches return up to ten matches by default. Set native ranking options with
`toolSearch: { topK: 20, minScore: 0 }`; an explicit `topK` overrides the default.

Deferred loading does not summarize or weaken the selected tool's schema.
Large individual contracts can still exceed a model's context or token-rate
budget. Prefer the provider's targeted tools when available. Loaded tools follow
the conversation context; starting a new conversation avoids carrying tools
loaded by earlier searches.

Streaming tools are automatically excluded from Code Mode while remaining
directly callable. Declare the capability once on the tool with native MCP
metadata: `mcp: { _meta: { [STREAMING_TOOL_META_KEY]: true } }`, importing
`STREAMING_TOOL_META_KEY` from `@dbx-tools/appkit`. `ToolRegistryPlugin` preserves
this metadata through AppKit discovery and Mastra adaptation. Brand generation,
artwork repair, web search, and Genie streaming tools already declare it. No
matching consumer include/exclude list is needed. This preserves native progress
and avoids Code Mode's independent execution deadline.

## Chat diagnostics

Mastra assistant messages link to their exact MLflow trace when the viewer can
read the configured experiment. The server persists the trace identity with
completed messages, so the link and trace feedback remain available after a
history reload. Legacy messages without trace identity show no trace action.
A Mastra turn that calls Genie still opens its Mastra trace.

Direct Genie chats instead offer **Open Genie conversation** to confirmed
managers of the configured space. Authorization uses the signed-in user's OBO
identity and the existing `genie` API scope; no extra permissions scope or
service-principal fallback is used. The capability result is cached for 30
seconds per user, token identity, workspace, and space. Denied, unsupported,
canceled, or failed checks hide the action without blocking chat or history.

## Trace destinations

To override an experiment-linked trace destination, set
`MLFLOW_UC_TRACE_PREFIX=catalog.schema.prefix`, or set all three of
`MLFLOW_UC_CATALOG`, `MLFLOW_UC_SCHEMA`, and `MLFLOW_UC_TABLE_PREFIX`.
The separate variables take precedence when any is present; partial or invalid
explicit configuration disables promotion rather than falling back to another
destination. With no explicit destination, experiment-linked discovery applies.
Invalid explicit configuration emits one actionable warning; chat and raw OTLP
span export remain independent.

On Databricks Apps, AppKit remains the only OpenTelemetry provider. Trace-info
promotion runs asynchronously with bounded concurrency and a request timeout.
Previews contain at most 8,000 characters of user and assistant text; structured
tool results and raw stream envelopes are excluded. Session, user, model, Genie
use, authentication mode, status, duration, and configured tags accompany the
trace. Export flushing runs only during graceful shutdown, never after a turn.

## Reference

- [Generated API reference](https://docs.dbx.tools/api/appkit-mastra/)
- [React client package](../../ui/mastra)
- [Browser-safe contracts](../../shared/mastra)
