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
repeating remote filesystem ingestion. Saved discoveries remain readable after
the normal freshness deadline and refresh in the background on restoration.
Active scopes continue the five-minute background refresh policy; refresh
failures retain the previous values. Authorization scopes remain isolated, and
filesystem mutations invalidate matching entries. Production remains memory-only
by default with its normal hard TTL.

Mastra's skill search index is still process-local. After a restart it rebuilds
from restored skill files; only the remote filesystem reads are persisted. To
force a cold reload, remove the project's `appkit-files` dbx-tools cache file.

In development mode, chat stream errors and durable Raw Events replay include
available native error details: messages, stacks, nested causes, provider status,
request identifiers, and response diagnostics. Credential fields, authorization
values, and configured secrets are redacted. Production streams keep a generic
error message. Raw Events contains the replayed stream, not a separate dump of
server logs or every tracing span.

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

## Use AI Decide model selection

Set an agent or request model to an AI Decide virtual model: `ai-decide-auto`
chooses across every eligible catalog tier, and `ai-decide-frontier`,
`ai-decide-advanced`, `ai-decide-fast`, or `ai-decide-economy` restrict the
choice to that tier. Mastra passes the current turn to
[@dbx-tools/model-runtime](../model-runtime) in process. The runtime resolves
a concrete AI SDK model before prompt preparation. No local proxy or external
client protocol conversion is needed.

Mastra applies the returned model and supported reasoning effort to the native
provider request. It also offers the `request_model_upgrade` tool on
AI Decide-routed runs. The selected model, route, tier, decision record
identifier, confidence, optional explanation, and preparation and router timings
remain available in the model-route metadata used by chat diagnostics and usage
events.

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

The generated `external_*` functions exist only inside `execute_typescript`;
they are not direct tool names or loading aliases. Load the exact catalog name,
wait for success, then call that same name directly.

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

## Build a focused agent

An agent that does one job works better with a small tool set. These agent options
pass straight to Mastra:

- `mcpServers`: MCP services the agent uses, by plugin name. An agent with
  `ambientTools: false` gets none unless it lists them.
- `codeMode: { transport: "auto", direct: [...] }`: the agent calls the listed tools
  itself and reaches every other tool only from Code Mode. Keep tools that return
  images in `direct`: programs cannot show them to the model, and receive raw bytes.
- `defaultOptions`, `errorProcessors`: native Mastra run options and error processors.
- `isTaskComplete`: a function that returns Mastra's native completion check, so a run
  continues until its result passes. It receives `tools()`, the agent's MCP tools, and
  `models(...ids)`, models for a reviewing agent. Both use the caller's credential.
- `modelOverride: false`: keep the agent's own models when a request, or the agent that
  delegates to it, picks another one.
- `attachmentReferences: true`: attached images get a `file-ref:` the agent can pass
  to a tool that takes a file.
- `agents`: ids of registered agents this one can delegate to. Mastra gives the
  parent an `agent-<id>` tool and passes the conversation, including attached files.
  The parent's system prompt is not passed on.
- `savedWork(toolResults)`: describe what a delegated run saved before it failed. The
  parent receives the text with the error, so it can still give the user the result.

List an agent's id in `mcp.featuredAgents` to give MCP clients an `agent_<id>` tool.

## Documented model limits

Each model call follows the limits in the model's catalog record, as the model
gateway does. A step whose `toolChoice` is `required` or a named tool fails
before it is sent when the model's catalog record sets `forced_tool_choice:
false`; use `toolChoice: "auto"` or another model. AI Decide chooses the model
once per request, before any step's `toolChoice` is known, so it does not
exclude these models. An adaptive-only Claude gets adaptive thinking when a
step sets budgeted `thinking` provider options. A gateway-only model uses its
native Unity Gateway API: Anthropic Messages for Claude.

## Fall back to another model

List several endpoints in an agent's `model`, or in the plugin's `defaultModel`:

```ts
createAgent({
  instructions: "...",
  model: ["databricks-gpt-6-luna", "databricks-claude-opus-5-5"],
});
```

[`@dbx-tools/model-runtime`](../model-runtime) handles retries, cooldowns, and
fallback for the run:

- The run starts on the first listed model that is not cooling down.
- When a call fails with a rate limit or another availability error before it returns a
  stream, the same step runs on the next available model. Mastra rebuilds the
  prompt for it.
- Later steps stay on the model that answered, which keeps its prompt cache. A
  run moves at the start of a step only when its model is cooling down and
  another is available.
- Runs in the same workspace for the same caller share cooldowns, so a new run
  skips a model that an earlier run found rate limited.
- Once a call returns a stream, it is never retried or replayed on another model.

Every model uses the caller's credential, and the run's model and cost details
name the one that answered. A model picked for one request replaces the whole
list. AI Decide runs work the same way, using the ranked choices from the decision.

`defaultModelFallbacks` is different: it only chooses an available model before a run
starts, and does nothing when a call fails.

## Route subagents with AI Decide

`aiDecideSubagentScope` sets how a delegated agent that uses an `ai-decide-*` model
is routed. `agent`, the default, decides from the task the parent delegated and keeps
that agent's decision and upgrades separate, at the cost of at least one more routing
call per agent. `session` shares the parent conversation's decision.

## Choose how often AI Decide switches models

By default AI Decide picks a model on the first message and keeps it for the
conversation. It also takes the stronger of its top two models when the choice is
close or its confidence is low. To decide again on every message and always take the
top choice:

```ts
mastra({
  aiDecideAffinity: "turn",
  aiDecideProbabilityMargin: 0,
  aiDecideConfidenceThreshold: 0,
});
```

Each new decision adds one routing call, and a model switch loses the previous
model's prompt cache.

## Add a plugin-provided MCP service

Implement the exported `MastraMcpProvider` interface on the plugin that owns the
service. Its `mastraMcpServer(applicationUserId)` method is the lazy loader:

1. Start the service if necessary and await its MCP-aware health endpoint or
   readiness loader. Keep startup coalescing, the timeout, cancellation, and
   successful readiness in that service owner. Health must confirm MCP
   initialization and tool discovery, rather than only an HTTP listener. Stop
   startup probes after readiness succeeds.
2. Return a native `MastraMCPServerDefinition` from `@mastra/mcp`, or `undefined`
   when disabled. Supply the native Streamable HTTP URL and transport settings;
   let Mastra negotiate the protocol. Managed services use a random loopback port
   per launch.
3. Derive any user-specific transport identity from the trusted
   `applicationUserId` argument, which is `null` for local anonymous use. Durable
   resource IDs are not user IDs. Use the owning authentication package for
   credentials; browser or OBO context may be absent during durable execution.
   Service-principal access applies only to operations authorized for the
   application.

Register the providing plugin alongside `mastra()`. Agent construction calls the
shared `registerMCP` helper automatically; no tool list or extra registration call
is needed. Registration and application startup do not contact the service. The
first agent tool resolution awaits the provider loader before native discovery.
`ambientTools: false` opts an agent out of inherited MCP tools; `mcpServers` selects
the ones it needs.

Keep callback references such as `requireToolApproval` stable across loader calls.
`registerMCP` supplies stable application-and-user client IDs so Mastra's native
client cache can reuse connections. Serialized tool-definition catalogs use
`@dbx-tools/cache` with a five-minute TTL and the cache owner's default bounded
capacity. Concurrent loads coalesce; failed or partial discovery is rejected
without caching it. Mastra's `toolsFromDefinitions` rebuilds executable tools
without a handshake on every turn. Catalogs do not store tool results or
authorization decisions.

Providers can implement `mastraMcpRunsWithoutApproval(definition)` to let reads and
reversible writes to the caller's own content run without asking. The host honors
it only when the tool declares `readOnlyHint: true` or both `readOnlyHint: false` and
`destructiveHint: false`. Cleared tools can also be called from Code Mode. Keep
sharing, publishing, access, and account tools gated.

Providers can implement `mastraMcpApprovalScope(call, definition)` to identify
an explicit resource for repeated edits in one turn. Return no scope for implicit
targets or operations that need separate permission. The native tool definition
must explicitly declare both `readOnlyHint: false` and `destructiveHint: false`.
The shared helper preserves the provider's approval policy and records a
process-local grant only after successful approved execution through native
Mastra tool hooks. Failed, denied, destructive, and unscoped calls never grant
reuse. Grants are isolated by trusted user, thread, server-issued turn token,
provider, and resource. They expire after one hour, are bounded to 1,000 entries,
and are lost on restart or eviction; losing a grant requires approval again.

Agents check MCP readiness and discovery in Mastra's input stage before model
execution. A failure surfaces as a failed turn instead of allowing durable
execution to continue with an empty tool catalog. A later request retries.

For an independently composed agent host, import `registerMCP` from this package,
call it once with the host's plugin context, and call its `resolve(requestContext)`
before model execution for each request, including durable runs. The request context must contain `MASTRA_APPLICATION_USER_KEY`
with a trusted string or explicit `null`; an absent identity exposes no provider
tools. Await `shutdown()` when the host stops, not after each turn. `buildAgents`
already owns registration and cleanup through `disconnectMcpClients`; do not add
a second registration path to a host using it.
Independent hosts that opt into resource approval reuse must also install
`approvalHooks(requestContext)` through native Mastra execution options and use
a trusted server-issued `MASTRA_MCP_APPROVAL_RUN_KEY` for the turn and its resumes.

The provider interface and registration helper are service-agnostic. Keep health
URLs, service startup, and credential policy in the providing plugin. Do not
translate MCP schemas, maintain action-tool wrappers, or add a parallel connection
cache. The [slides plugin](../appkit-slides/README.md#agent-tools-and-approval)
uses this same registration path.

## Pass stored files to MCP tools

A plugin that stores a user's files can keep their bytes out of the model. It
implements `MastraFileReferenceProvider`, puts a reference that starts with
`MASTRA_FILE_REFERENCE_PREFIX` in its model-facing output, and resolves it only
for that user. The plugin that owns an MCP server calls `resolveFileReference`
from the server's `fetch` before the request is sent.

An agent with `attachmentReferences` also names each image the user attaches, so it
can place one with the same tools. The model still sees the image. References work
only for that user, last six hours, and are held in the app's memory.

## Read remote MCP skills

Shared `registerMCP` also supplies `mcp_list_skills()` and
`mcp_read_skill({ serverName, uri, ref? })`. These read-only tools use Mastra's
native MCP Skills extension client: standard `skills/list`, `skills/get` and
resource reads, not provider-specific skill tools or a copied workspace tree.

Discovery returns names, descriptions and entrypoint URIs grouped by provider.
Read an entrypoint, then request supporting files with `ref` as needed. Skill
operations do not run during application setup, ordinary MCP readiness or tool
discovery. They reuse the same trusted application/user connection and shutdown
path as other MCP operations. `ambientTools: false` opts an agent out.

The native SDK validates manifests, file sizes, digests and entrypoint
frontmatter. Text stays text; binary resources return base64. Dynamic skills
retain `verified: false`. Reads do not execute scripts, install skills, grant
write approval or merge content into the local/workspace skill catalog.

Listing reports `complete: false` and names failed providers when discovery is
partial. Servers without the extension contribute no skills; an explicit read
against an unsupported or unavailable provider fails without a compatibility
fallback. Only configured providers are addressable, and trusted execution
context—not model arguments or durable resource ids—selects the user.

## User credentials in long runs

Tools that act as the signed-in user pause before the forwarded credential
expires, and the chat offers **Continue**. Only the user who started the run can
continue it, and a paused tool never switches to the service principal. See
[User credentials in long runs](../../../../docs/appkit-mastra.md#user-credentials-in-long-runs)
for the limits and for adding the same check to your own tools.

## Chat diagnostics

Mastra assistant messages link to their exact MLflow trace when the viewer can
read the configured experiment. The server persists the trace identity with
completed messages, so the link and trace feedback remain available after a
history reload. Legacy messages without trace identity show no trace action.
A Mastra turn that calls Genie still opens its Mastra trace.

Durable chat also stores the accepted run id and selected model on the
accepted user message before model execution. This lets a reloaded interrupted
turn resolve its native replay even when no assistant message reached memory.
Completed response steps retain cumulative model usage on the native response.
The plugin leaves Mastra `savePerStep` disabled: that option awaits each memory
flush before the next step instead of performing best-effort background writes.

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

## Built-in activity labels

The native agent factory registers one output processor for built-in presentation
metadata. It uses native processor hooks and the custom writer; it does not wrap
tool execution or change results sent to the model. Durable writers persist the
correlated before/after snapshots through native messages, including approval
suspension and resume. A before label is not execution-start evidence.

`load_tool` reports `Loaded N tools` only for a successful positive safe-integer
batch count. Zero, missing, or invalid counts retain `Load Tool`. `search_tools`
distinguishes search results from its actual auto-loaded list, including an empty
loaded list. Structured `search_skills` reports its result count, and successful
`load_skill` reports `Skill ready` with the supplied skill name. Native failures
and unresolved targets override success-only labels. Text-returning `skill`,
`skill_search`, and `skill_read` retain their output without prose-derived counts
or persistent activation claims. Unknown tools receive no built-in semantics.

Presentation is optional at the existing shared progress boundary. Malformed
metadata degrades to native labels and payloads; older stored messages need no
migration. Renderers consume this metadata without their own built-in result map.
