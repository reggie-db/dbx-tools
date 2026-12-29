# AGENTS.md

Package-scoped rules. The repository-wide rules in the root [AGENTS.md](../../../../AGENTS.md) also apply. Update this file first when these behaviors change.

## Adding MCP services

- Use native Mastra MCP registration and discovery. Sibling AppKit plugins
  implement `MastraMcpProvider` from `@dbx-tools/appkit-mastra`; the shared
  `registerMCP` helper discovers them during agent construction. Return native
  `MastraMCPServerDefinition` settings. Do not add AppKit action-tool wrappers,
  custom MCP adapters, schema conversion, or per-service tool inventories.
- Keep registration and application startup free of MCP network calls. The
  provider's lazy loader starts its service if needed and awaits readiness before
  returning the connection settings on first use. Coalesce concurrent startup.
  Use the service owner's health endpoint or readiness loader; a listening HTTP
  port, favicon, or generic application health response is insufficient.
  Readiness must confirm MCP initialization and tool discovery. Stop startup
  probes after success and bound failure with the owner's startup timeout.
- Keep shared registration, discovery, and cache helpers service-agnostic.
  Service routes, startup, health semantics, and credentials belong to the
  providing plugin or upstream service. Managed local servers use a random
  loopback port per launch. Let Mastra negotiate Streamable HTTP; pin an older
  protocol only for a demonstrated compatibility requirement.
- Shared MCP skill tools use Mastra's native Skills extension APIs for
  discovery, manifests and verified resource reads. Keep bodies and references
  remote until requested, qualify skills by provider, and preserve trusted user
  isolation. Do not copy skills into workspace catalogs, implement the protocol
  or verification locally, or fall back to provider-specific compatibility tools.
- When MCP providers are registered, append one concise shared instruction that tells
  agents to discover provider guidance with `mcp_list_skills` and read selected files
  with `mcp_read_skill`. Keep this provider-neutral and load guidance progressively.
  Host prompts may identify a relevant domain, but must not replace the standard tools
  with provider-specific skill aliases.
- Surface MCP readiness and discovery failures before model execution, including
  durable turns. Do not let a failed dynamic tool resolver silently turn a
  configured agent into a tool-free agent. Exercise the native durable execution
  path in regression tests, not only direct tool listing.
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
- Test the published plugin registration path, pending readiness, concurrent
  first use, warm-turn cache reuse, failed-discovery retry, user isolation, and
  shutdown. Keep detailed invariants and deterministic tests in the owning
  modules. See the MCP provider workflow in
  [the package guide](README.md).
- When the request workspace is not authorized for inference, configure one
  explicit `modelWorkspaceClient`. Every model-backed plugin capability must use
  that client, including internal summaries, titles, charts, suggestions,
  approval explanations, and image discovery; never let those helpers fall back
  to the ambient request/OBO customer workspace.
- Approval-gated tools are direct-only. Keep every tool with
  `requireApproval: true` out of Code Mode declarations and dispatch, including
  request-resolved MCP tools, so `execute_typescript` cannot bypass the native
  human-approval suspension. The direct tool remains discoverable and callable.
- Gate destructive or shared changes. Release only reversible writes with
  `mastraMcpRunsWithoutApproval`.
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

## Durable Raw Events and run persistence

Resolve credentials from the live `mastra__user` on the current request. Keep
clients and credential expiry out of snapshots, logs, and suspension payloads.
Check the original run, thread, resource, and pending call before resuming.
Reauthorization requires the same user's current OBO request and never grants
approval. Resume accepted work by its existing identifier; never repeat an
unconfirmed write.

Raw Events downloads are durable-only. Fetch the native server replay on demand,
including failed turns, rather than retaining a second browser event collector.
Include user input and requested/selected model metadata when available. Enforce
the caller's run ownership. Allow reloaded incomplete turns to download available
replay with an explicit completeness marker; reject empty or expired replay.
A terminal event after a resumed approval supersedes earlier suspension events.
An observer timeout still marks the replay incomplete.
Keep available model, usage, retry and trace diagnostics visible without answer
text, but do not offer Markdown or PDF for activity-only turns. Non-durable turns
must not offer Raw Events.
Persist the accepted turn's run and model association on its native input message
so reloaded interrupted turns remain discoverable before any answer is saved.
In development mode, preserve available native error details in chat streams and
Raw Events replay, including nested causes and provider response diagnostics.
Keep credentials redacted and production error messages safe. Reuse the native
durable event log rather than introducing a second diagnostic event store.
Keep available model usage on native response messages at completed steps.
Live stream-only metadata is insufficient for reloaded turn diagnostics.
Do not enable `savePerStep` globally or bypass its await: native step flushes
delay the next step. Reuse native accepted-input and terminal persistence;
do not add a parallel message or event store. Preserve query parameters when
rewriting mount-relative custom routes, including the replay snapshot selector.
Probe replay through the API, not browser download controls. Use
`bun scripts/chat-trace-probe.ts --app http://127.0.0.1:8585 --agent support --thread <threadId> --replay-run <runId> --output .tmp/turn-replay.json`
to inspect a saved run without starting a model turn or opening a download dialog.
Browser checks may inspect export controls without activating downloads.

Rendering rules for activity and exports are in [`packages/js/ui/mastra/AGENTS.md`](../../ui/mastra/AGENTS.md).
