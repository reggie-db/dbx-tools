# AGENTS.md

The root [AGENTS.md](../../../../AGENTS.md) also applies. Update this file first when these behaviors change.

## Adding MCP services

- Use native Mastra MCP registration and discovery. Sibling AppKit plugins
  implement `MastraMcpProvider` from `@dbx-tools/appkit-mastra`; the shared
  `registerMCP` helper discovers them during agent construction. Return native
  `MastraMCPServerDefinition` settings. Do not add AppKit action-tool wrappers,
  custom MCP adapters, schema conversion, or per-service tool inventories.
- Keep file bytes out of model context: pass `MastraFileReferenceProvider`
  references and substitute bytes, for the caller only, on the server's `fetch`.
  Images a tool returns for viewing are the exception: `registerMCP` passes them
  to the model, and `toolImageProcessor` drops them from earlier turns and for
  models that cannot take images in tool results, including every Chat-protocol
  model.
- Keep registration and application startup free of MCP network calls. The
  provider's lazy loader starts its service if needed and awaits readiness before
  returning connection settings on first use. Coalesce concurrent startup. Use
  the owner's readiness check; a listening port or generic health response is
  insufficient. Readiness confirms MCP initialization and tool discovery, stops
  probing after success and fails within the owner's startup timeout.
- Keep shared registration, discovery, and cache helpers service-agnostic.
  Service routes, startup, health semantics, and credentials belong to the
  providing plugin or upstream service. Managed local servers use a random
  loopback port per launch. Let Mastra negotiate Streamable HTTP; pin an older
  protocol only when compatibility requires it.
- Use Mastra's Skills extension for discovery, manifests and verified reads.
  Scope skills to provider and trusted user. Keep bodies and references remote
  until requested. Never copy skills into workspace catalogs or reimplement
  the protocol or verification.
- When providers register, append one shared instruction: discover guidance with
  `mcp_list_skills`, then read selected files with `mcp_read_skill`. Host prompts
  may name a domain. Never substitute provider-specific tools or aliases.
- Fail before model execution if MCP readiness or discovery fails, including
  on durable turns. Test the native durable path: a failed resolver must never
  silently remove the agent's tools.
- Reuse Mastra's native MCP client cache with stable configuration and callback
  references, scoped to the application and trusted user identity. Use
  `@dbx-tools/cache` for bounded, expiring tool-definition catalogs and coalesced
  loads; do not build another connection cache. Reject failed or partial
  discovery rather than caching it. Rehydrate tools through Mastra's native API;
  do not cache tool results, writes, or authorization decisions.
- Resolve identity from trusted application context, never a durable resource ID.
  Durable service operations that permit application identity must use the owning
  auth package's service-principal credentials when browser or OBO context is
  unavailable; never bypass a user-authorized permission boundary or persist
  caller credentials in catalogs. Disconnect MCP clients at application shutdown,
  rather than after each turn, and use `@dbx-tools/core` for owned process cleanup.
- Test the published registration path, pending readiness, concurrent first use,
  warm cache reuse, failed-discovery retry, user isolation and shutdown. See the
  [package guide](README.md).
- When the request workspace is not authorized for inference, configure one
  explicit `modelWorkspaceClient`. Every model-backed plugin capability must use
  that client, including internal summaries, titles, charts, suggestions,
  approval explanations, and image discovery; never let those helpers fall back
  to the ambient request/OBO customer workspace.
- Approval-gated tools are direct-only. Keep every tool with
  `requireApproval: true` out of Code Mode declarations and dispatch, including
  request-resolved MCP tools, so `execute_typescript` cannot bypass the native
  human-approval suspension. The direct tool remains discoverable and callable.
- Gate destructive or shared changes. Only provider-authorized reads and explicitly
  non-destructive reversible writes can use `mastraMcpRunsWithoutApproval`. Keep
  per-call approval predicates out of Code Mode. Scope discovery and skill reads to
  the agent's selected providers. In focused Code Mode, exclude direct tools from
  programs so their model-facing projections cannot be bypassed.
- Group repeated approvals only through the shared Mastra MCP registration
  policy and native tool hooks. Providers identify the resource scope; the host
  limits reuse to the trusted caller and current run. Grant reuse only after an
  approved operation executes, never while evaluating its approval predicate.
  Missing targets, unknown annotations and destructive operations retain their
  individual approval gates. Lost process-local grants must require approval again.
- Sidecars using app-owned PostgreSQL storage must use a stable, dedicated
  schema, never a schema derived from the connecting principal. Before minting
  their connection endpoint, use AppKit's central schema preparation helper to
  normalize access against the application's storage schema. Do this lazily
  before sidecar launch, not by blocking application startup on service health.
  Keep schema and grant policy in `@dbx-tools/appkit`, not in individual MCP
  plugins. Never fall back to `public` after a permission failure.

## Model execution

Resolve Databricks model identity before Mastra prepares the prompt. Pass an
explicit caller or configured workspace client to the in-process model gateway;
never call a local gateway HTTP listener. AI Decide is the only virtual router.
Keep Mastra's native prompt preparation for explicit fallback models and preserve
credential pause and resume. Do not retry a stream after it has been handed off.

## Step budgets

A step budget is the first AI Decide progress check, and a hard limit only where
AI Decide is unavailable. Never also pass `maxSteps`, including from
`defaultOptions` or a delegation: Mastra enforces it over `stopWhen`.

## Durable Raw Events and run persistence

Resolve credentials from the live `mastra__user` on the current request. Keep
clients and credential expiry out of snapshots, logs, and suspension payloads.
Check the original run, thread, resource, and pending call before resuming.
Reauthorization requires the same user's current OBO request and never grants
approval. Resume accepted work by its existing identifier; never repeat an
unconfirmed write.

- Offer Raw Events only for the caller's durable runs, including failed and
  reloaded turns. Fetch native replay on demand. Include available user input
  and requested/selected model metadata. Mark partial replay explicitly; reject
  empty or expired replay. A terminal event after approval resumes supersedes
  earlier suspensions. Observer timeouts still mean incomplete replay.
- Show available model, usage, retry and trace diagnostics even without answer
  text. Hide Markdown and PDF exports for activity-only turns.
- In development, preserve native errors, nested causes and provider diagnostics
  in chat and replay. Redact credentials and keep production errors safe.
- Persist run and model on the native accepted input so interrupted turns survive
  reload before any answer. Keep available usage on native response messages at
  completed steps. Reuse native input and terminal persistence; never add a
  browser collector or parallel message or event store. Step flushes delay the
  next step: never enable `savePerStep` globally or bypass its await.
- Preserve query parameters on mount-relative rewrites, including the replay
  snapshot selector.

Publish work inside a call, such as a delegated agent's tools or brand stages, as
`tool_call` progress events with bounded payloads. Later progress for that work
uses the nested call's own id. Producers add no other event shape for nesting.
Keep Mastra's sub-agent metadata parts off: each one repeats every child result,
so a long run sends hundreds of megabytes.

Probe replay through the API:
`bun scripts/chat-trace-probe.ts --app http://127.0.0.1:8585 --agent support --thread <threadId> --replay-run <runId> --output .tmp/turn-replay.json`
Browser checks must not activate downloads.

Activity and export rendering rules: [`ui/mastra/AGENTS.md`](../../ui/mastra/AGENTS.md).
