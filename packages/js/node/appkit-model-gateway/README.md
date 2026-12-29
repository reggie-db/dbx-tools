# @dbx-tools/appkit-model-gateway

Expose models in a Databricks workspace through OpenAI Responses, OpenAI Chat
Completions, Anthropic Messages, embeddings, and Codex-compatible APIs. The
gateway discovers the workspace catalogue and selects a compatible Databricks
route for each request.

## Choose embedded, foreground, or service mode

Register the AppKit plugin when model routes belong to an existing application.
Run `dbx model-gateway` for a foreground loopback endpoint used by local tools.
Use `dbx model-gateway service install` when that local endpoint must continue
after the terminal closes.

## Register the AppKit plugin

```ts
import { createApp, server } from "@databricks/appkit";
import { modelGateway } from "@dbx-tools/appkit-model-gateway";

await createApp({
  plugins: [modelGateway(), server()],
});
```

AppKit mounts the plugin routes under `/api/model-gateway/v1/*`. The
[@dbx-tools/cli](../../cli/dbx-tools) provides foreground server construction,
current-user service management, and standard root compatibility paths.

## Connect a client

Use the standalone CLI when a tool expects an OpenAI-compatible base URL:

```sh
dbx model-gateway \
  --profile PRIMARY-PROFILE \
  --profile FALLBACK-PROFILE \
  --listen tcp://127.0.0.1:4000
```

Discovery merges models from every configured profile, including Unity Gateway
services that have no legacy Model Serving endpoint. Requests try profiles that
advertise the selected model in declaration order. A model available only in a
fallback profile routes directly to that profile. When an inference request
receives HTTP 429, the gateway retries the same model through the next eligible
profile.
Cooldowns are shared by workspace and model id, so two profiles for the same
workspace do not bypass the same limit. After the reported retry interval
expires, requests return to the first profile automatically.

The model list refreshes in the background every five minutes while the gateway
is in use. Requests keep receiving the current list during a refresh, so a slow
workspace listing does not delay them and a new model can take a few minutes to
appear. If a listing fails, its models stay listed for up to seven days and the
gateway retries every minute. The standalone gateway also saves the list, so it
answers immediately after a restart.

### Scope personal access tokens

A scoped personal access token for a gateway profile needs these scopes:

| Scope                     | Access       | Why                                                                                                                                                                                                                                      |
| ------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `model-serving`           | Read + Write | Model discovery (`GET /api/2.0/serving-endpoints`) and the shared inference routes `/serving-endpoints/responses`, `/serving-endpoints/chat/completions`, and the other OpenAI- and Anthropic-compatible `/serving-endpoints/...` paths. |
| `ai-gateway`              | Read + Write | `system.ai.*` Responses traffic, including Codex, through `/ai-gateway/codex/v1/responses`, plus Smart Router selection.                                                                                                                 |
| `model-serving-inference` | Read + Write | Only embeddings, which use `/serving-endpoints/{name}/invocations`.                                                                                                                                                                      |
| `ai-functions`            | Read + Write | Only the AI Decide virtual model (`/api/2.0/ai-functions/ai-decide`).                                                                                                                                                                    |

Inference is a `POST`, and a `Read` scope rejects every `POST` with HTTP 403
(`Provided access token has scope(s) [model-serving:read] that cannot send a
POST request to this endpoint`). `model-serving-inference` alone is not enough:
Databricks checks the shared `/serving-endpoints/...` routes against
`model-serving`, not `model-serving-inference`. `model-serving` with write
access also allows endpoint management; no narrower scope covers those routes.
Fallback profiles contribute to discovery and inference, so they need the same
`model-serving` and `ai-gateway` access. Scope changes on an
existing token can take a few minutes to take effect.

`Retry-After` takes precedence over a JSON `retry_after` value. When Databricks
reports a workspace tokens-per-minute limit without either value, the gateway
uses a 60-second cooldown; other 429 responses use 15 seconds.

The system-model preference routes non-exact Responses requests, including
Codex traffic, through `system.ai.*` AI Gateway services instead of workspace
serving endpoints. Codex model slugs follow the same choice. An exact endpoint
id or `system.ai.*` name always wins. Models available only through Unity Gateway
always use `/ai-gateway/mlflow/v1/responses`, with protocol translation for Chat
Completions and Anthropic clients. Their discovery names retain the
`databricks-` prefix; the upstream request uses the canonical `system.ai.*` name.

Configure the client with
[http://127.0.0.1:4000/v1](http://127.0.0.1:4000/v1). For an embedded AppKit
route, use the app origin plus `/api/model-gateway/v1`.

The standalone gateway requires its bearer token on every request, including
requests from the same machine. Print it with `dbx model-gateway token` and set
it as the client's API key.

The gateway supports:

- OpenAI Responses and Chat Completions.
- Anthropic Messages.
- OpenAI-compatible embeddings.
- Codex model discovery and Responses traffic.

`dbx model-gateway` runs `startModelGateway()` from
`@dbx-tools/appkit-model-gateway/standalone`, which a Node program can call
directly. It serves the same routes as the plugin from the server origin, with the
health check at `/api/healthz`.

```ts
import { startModelGateway } from "@dbx-tools/appkit-model-gateway/standalone";

await startModelGateway({ profile: ["DEVELOPER"], listen: "127.0.0.1:4000", allowLoopback: true });
```

## Select through AI Decide

Choose the virtual model `ai-decide` to select a concrete workspace endpoint,
supported reasoning effort, and compatible gateway route through one Databricks
AI Decide v2 request. The gateway builds candidates from the live model
registry, rejects request-incompatible models, validates the returned selection
against a fresh registry read, and applies the selected effort before inference.
For OpenAI Chat, Anthropic Messages, and OpenAI Responses requests, the gateway
uses `decodeGatewayRequest()` once to build canonical AI SDK `ModelMessage[]`.
AI Decide receives a bounded disposable projection of those messages. The
projection is discarded after selection and never becomes inference input.

A direct selected route continues from the request body. An AI SDK translation
route reuses the already-decoded messages and translates only when the selected
upstream requires it.

AI SDK-native consumers can pass already-decoded messages through the router's
`source: "messages"` input. This avoids a wire-protocol decode and is the
preferred path for native OpenCode integration.

The optional `x-dbx-tools-ai-decide-objective` request header accepts
`automatic` or a catalog model tier, such as `frontier`, `advanced`, `fast`, or
`economy`. The default is `automatic`. Auto and tier selectors receive all
available catalog tier definitions, including task descriptions and
`use_cases`. The shared selector restricts tier objectives to matching models
and keeps eligible task guidance within the AI Decide request budget. Custom
registries may omit the selection feed or its metadata; routing still works
without that guidance. Only AI Decide inference loads the selection feed.

Responses identify the concrete model through `x-dbx-tools-ai-decide-model`,
repeat the objective through `x-dbx-tools-ai-decide-objective`, and include
`x-dbx-tools-ai-decide-confidence` when the service returns confidence.

AI Decide availability is scoped to the active workspace identity and requires
at least two compatible candidates. The gateway preserves Smart Router,
rate-limit fallback chains, cooldown behavior, and operational event ownership
as separate routing layers.

## Configure rate-limit fallback models

Declare each named chain with a repeated option. Member names use the same
exact and fuzzy model selection as ordinary requests:

```sh
dbx model-gateway \
  --profile PRIMARY-PROFILE \
  --profile FALLBACK-PROFILE \
  --rate-limit-fallback-model code:gpt-6.1,gpt6,gpt5.6 \
  --rate-limit-fallback-model quick:gpt6,gpt5.6
```

Clients select `code` or `quick` as a normal model id. For each member, the
gateway tries profiles in declaration order. It moves to the next member only
after every eligible profile for the current member returns HTTP 429 or remains
in cooldown. Non-429 responses stop the chain. A member that cannot preserve
required request features is skipped without sending a degraded request.

Configured chains are included in both discovery formats. The configured name
remains the selectable OpenAI model id and is humanized for display. For
example, `gpt-code` is returned as OpenAI id `gpt-code` with name `GPT Code`,
and as Codex slug `databricks/gpt-code` with display name
`Databricks GPT Code`.

Virtual names may include a provider, such as
`databricks/gpt-code:model-1,model-2` or `openai/gpt-code:model-1,model-2`.
Codex discovery adds `databricks/` only to unqualified names; an explicit
provider is preserved without double-prefixing. OpenAI discovery retains the
configured name. Provider qualification names the virtual model; it does not
change the configured upstream members or workspace profiles.

Discovery advertises only capabilities, input modalities, and reasoning efforts
shared by every member. Context, input, and output token limits use the minimum
documented value across the chain; a field is omitted when any member's value
is unknown. A default reasoning effort is advertised only when every member
agrees and the effort is shared. OpenAI and Codex entries describe the virtual
model and its ordered members rather than borrowing one member's catalog record.

Every member attempt starts from the original request. Temperature, route, and
reasoning effort are adapted independently for the selected concrete model, so
an explicit `xhigh` request becomes `high` when that is the nearest supported
effort at or below the request. The gateway never replays a successful stream
on another model.

Cooling attempts are skipped rather than awaited while another member is
available. After the preferred member's cooldown expires, the next request
probes it again. If all compatible attempts are limited, the gateway returns
HTTP 429 with the earliest known `Retry-After` interval. Successful chain
responses identify the selected concrete model and zero-based chain rung in
`x-dbx-tools-selected-model` and `x-dbx-tools-chain-rung`.

Embedded callers can tune traversal and cooldowns with the programmatic
`rateLimitFallbackRules` option. This object is intentionally not exposed as
CLI flags:

```ts
import { modelGateway } from "@dbx-tools/appkit-model-gateway";

modelGateway({
  profiles: [
    { profile: "<PRIMARY_PROFILE>", workspace: primaryWorkspace, client: primaryClient },
    { profile: "<FALLBACK_PROFILE>", workspace: fallbackWorkspace, client: fallbackClient },
  ],
  rateLimitFallbackModel: ["code:gpt-6.1-sol,gpt-6-sol,gpt-5.6-sol"],
  rateLimitFallbackRules: {
    flow: {
      fallbackProfiles: true,
      fallbackModels: true,
      skipCooling: true,
    },
    cooldown: {
      defaultMs: 15_000,
      workspaceTokenMs: 60_000,
      minimumMs: 0,
      maximumMs: 3_600_000,
      upstreamHints: "prefer",
    },
    profiles: {
      "<FALLBACK_PROFILE>": { defaultMs: 30_000 },
    },
    models: {
      "databricks-gpt-6-sol": { workspaceTokenMs: 90_000 },
    },
    targets: [
      {
        model: "databricks-gpt-5-6-sol",
        profile: "<FALLBACK_PROFILE>",
        cooldown: { upstreamHints: "ignore", defaultMs: 45_000 },
      },
    ],
  },
});
```

Cooldown fields merge from the global policy, configured profile name, resolved
model id (falling back to the configured fuzzy member query), and the last
matching exact target. Later scopes override only the fields they provide. Use
`default` as the profile key for an unnamed profile. A resolved
`minimumMs > maximumMs` is rejected. With `upstreamHints: "prefer"`, a valid
`Retry-After` header wins over JSON `retry_after`; both are clamped to the
resolved bounds. `"ignore"` uses the local workspace-token or generic duration.

The flow defaults preserve normal chain behavior. `fallbackProfiles: false`
restricts each member to the first profile. `fallbackModels: false` restricts
the request to the first member. `skipCooling: false` waits for a cooling
eligible target instead of skipping it. These controls do not enable fallback
for non-429 responses, mid-stream replay, or retries beyond the existing
same-model compatibility retry.

## Subscribe to operational events

Add `--events` to expose the authenticated `GET /v1/events` SSE route and
enable the typed in-process `gateway.subscribe()` hook. Events are disabled by
default. Subscribers receive an instance-local counter snapshot followed by
named request, attempt, rate-limit, chain-movement, completion, usage, and
terminal HTTP events.
The lifecycle covers every inference route: concrete Chat, Responses,
Anthropic Messages, and embeddings requests, Smart Router and AI Decide
selection, and configured rate-limit fallback chains.

Request events distinguish the privacy-safe client or configured selection from
the concrete model actually attempted. For example, a request for `gpt-sol`
can produce an attempt with `requestedModel: "gpt-sol"` and
`actualModel: "databricks-gpt-6-1-sol"`. Smart Router, AI Decide, and named
chains keep their virtual alias as `requestedModel` while each attempt reports
its concrete `actualModel`. Recognized public identifiers preserve the spelling
actually supplied by the client, including a namespace such as
`databricks/gpt-sol`; matching may normalize that identifier internally, but
the event does not rewrite it to `gpt-sol`. Requests selected only by catalog
tier or automatic selection omit `requestedModel` and report
`selectionSource` plus `requestedModelTier` when applicable. Custom or
unresolved raw identifiers are replaced by a process-local opaque label.

`rate-limit.activated` records an observed HTTP 429 with the effective cooldown
interval and whether it came from a `Retry-After` header, JSON body, recognized
workspace token window, or the configured default. `rate-limit.recovered` is
emitted only after a later non-429 probe actually demonstrates recovery for the
same model/profile identity. Cooldown expiry by itself emits nothing; the feed
does not claim quota capacity or remaining requests.

Both the strict wire schema and its inferred discriminated-union type are
available from the browser-safe shared package. The requested/actual and
rate-limit, token-usage, and latency contract is wire version `4`:

```ts
import { ModelEventSchema, type ModelEvent } from "@dbx-tools/shared-model";

const event: ModelEvent = ModelEventSchema.parse(JSON.parse(data));
```

The allowlisted event schema excludes prompts, responses, tool content,
credentials, headers, profile names, workspace URLs, upstream request ids, and
unrestricted error bodies. Custom endpoint names use process-local opaque
labels. Publication is best effort and memory only: it does not write routine
telemetry to disk, does not replay events after restart, and subscriber failure
cannot change an inference outcome. Existing rate-limit and upstream-error
warnings remain in operational logs.

The publisher does not filter or store events for consumers. Subscribers own
their filtering, aggregation, and any persistence. When events are disabled,
the gateway does not allocate an instance id, event envelopes, timestamps, or
dispatch work. When enabled without subscribers, it retains only bounded
process-local request, attempt, and HTTP-status counters for the next snapshot;
it does not construct detailed events. With subscribers, each subscriber has a
32-event queue, at most one scheduled dispatch, and at most one callback promise
in flight. A pending callback promise pauses only that subscriber's delivery;
it does not pause inference. A full queue is replaced by one `gap` event and
that subscriber is removed after the gap is delivered.

Subscriber callbacks and SSE writes run after the inference publisher returns.
The gateway never awaits a callback, a returned promise, network drain,
filtering, storage, or external I/O. SSE serialization happens only in the
subscriber dispatch, and a response that reports backpressure receives a final
gap indication and is closed rather than awaited. Disconnect and gateway
shutdown clear queued events. There is no history buffer, replay store,
heartbeat, polling loop, or persistence.

`request.completed` means that gateway routing and dispatch finished and the
response status and headers are available, or that a pre-header error or abort
was classified. It does not mean that a streaming response body reached its
final chunk. The gateway does not tee or drain response bodies for telemetry,
and does not wait for body completion before returning headers.

`request.first-output` reports the first meaningful streamed output as `text`,
`reasoning`, or `tool-call`. `request.first-text` separately reports the first
visible-text delta, including when reasoning or a tool call arrived first.
Each is emitted at most once per returned response. Their monotonic `durationMs`
starts at gateway inference entry and ends when the existing body reader
observes the complete output frame. It includes routing, fallback, cooldowns,
and downstream consumption delay. Headers, heartbeats, role-only frames, empty
deltas, usage-only frames, and buffered nonstreaming responses do not produce
these events. This measures first observed output, not the provider's internal
first token or the client's rendered text.

`generation.finished` reports normalized provider finish reasons separately
from HTTP response delivery: `stop`, `length`, `tool-calls`, `content-filter`,
`error`, `other`, or `unknown`. A terminal marker without a documented reason
uses `unknown`; unrestricted provider reason strings are never published.
The event is emitted once when a terminal provider marker is consumed, or after
a buffered response's explicit finish reason is parsed. Cancellation or an
unmarked truncated stream does not invent a successful generation completion.

Every upstream dispatch has correlated `attempt.started` and
`attempt.completed` events. Completion includes monotonic `durationMs` until
headers or failure, excluding preceding cooldown waits. Its HTTP `status` is
omitted if no headers arrived; a bounded `errorCategory` explains the failure.
Compatibility retries and profile/model fallback retain one logical request
and distinct attempt numbers.

`cooldown.wait.started` and `cooldown.wait.ended` are emitted only when the
gateway actually waits, with `plannedWaitMs`, the model/profile identity, and
actual monotonic `durationMs` plus a completed, aborted, or error outcome.
Skipping a cooling target emits no wait events. Finishing a wait does not
demonstrate rate-limit recovery.

For responses returned to a subscriber, `request.usage` follows body
consumption (or cancellation) and carries the same `requestId`, privacy-safe
model labels, reported `inputTokens`, `outputTokens`, and `totalTokens`, plus a
`complete`, `partial`, or `unavailable` state. Omitted counts are unknown, not
zero. A `reason` explains missing or partial data; direct requests use
`source: "upstream"` and translated requests use `source: "ai-sdk"`. Anthropic
input includes cache read/write tokens, and cumulative streaming usage is not
summed across frames. Only the returned model's usage is reported for fallback
chains; rejected attempts do not count toward it. A client that never consumes
or cancels the body does not trigger `request.usage`.

When reported, `cacheReadTokens` and `cacheWriteTokens` are included in input
tokens, and `reasoningTokens` are included in output tokens. These detail counts
are not added again to totals. Missing detail counts remain unknown.

The observer copies at most 1 MiB of JSON bytes or 1 Mi characters of an SSE
event for inspection and
leaves the response bytes and backpressure unchanged. Direct Chat streams
without upstream usage are reported as unavailable rather than estimated from
text.

The HTTP adapter also emits `request.terminal`, correlated by `requestId`.
Its monotonic `durationMs` starts at HTTP handler entry and ends at the native
response `finish` or premature `close`, not upstream headers or the last
model token. `outcome: "completed"` identifies successful, fully written
responses; `"aborted"` identifies client cancellation, and `"error"` covers
HTTP failures and post-header transport errors. Keep those denominators
separate when calculating round-trip latency. `status` preserves the HTTP
status even when a stream fails after returning 200; pre-header cancellation
uses 499. In-process inference without the HTTP adapter does not emit this
HTTP-only measurement. Token availability and terminal HTTP timing are
independent: a response can complete successfully without reported usage.

Failed terminal events include bounded `errorCategory` and `failureStage`
diagnostics when observed, distinguishing validation, upstream headers/body,
and downstream delivery without publishing exception messages or response
content. An explicit in-band provider failure also produces an error terminal
outcome even when the HTTP response finishes with status 200.

These are sparse lifecycle observations, not per-token events. Subscribers
calculate rates, latency distributions, throughput, costs, and persistence.

This is same-process best-effort isolation, not preemption. A synchronous
in-process callback can still block the JavaScript event loop when its scheduled
turn runs. Callbacks should enqueue minimal work and return; CPU-heavy or
blocking consumers should move that work to their own process or worker.

## Use Smart Router

Select the virtual `smart-router` model from any supported chat protocol:

```json
{
  "model": "smart-router",
  "input": "Refactor the authorization layer across the repository"
}
```

Before returning `GET /v1/models`, the gateway makes one memoized
`task_v3` capability request to Databricks
`/ai-gateway/routing/v1/routes:select`. The virtual model is listed only when
that request succeeds for the active identity and live `system.ai.*`
candidates. Positive probes are shared for five minutes and concurrent probes
coalesce into one request. Stale values are returned immediately while
`@dbx-tools/cache` `refreshAfterWrite` coalesces one access-triggered background
refresh. An explicit inference request skips this synthetic preflight because
its real route selection is already the availability check.

For inference, the gateway extracts bounded task context from Responses input,
Chat Completions or Anthropic messages, plain text, or generic JSON objects. It
excludes credentials, tool schemas, and tool arguments. OpenAI-shaped requests
use the `codex` Smart Router harness policy; Anthropic Messages uses `claude`.
The selected route must match one of the offered, protocol-compatible live
models. There is no local tier classifier or fallback selector.

The same `smart-router` id works with Responses, Chat Completions, Anthropic
Messages, and Codex-compatible Responses traffic. Embeddings require an
explicit model. Explicit concrete models and model-tier headers continue to
win.

Smart Router selections are pinned for the logical user turn. The default store
uses AppKit `CacheManager`, so configured Lakebase/PostgreSQL persistence is
reused across app replicas. Supply `smartRouterStore` to use another storage
implementation with the same `get`/`set` contract, including a SQLite-backed
adapter. Only the selected model and bounded route metadata are stored; prompts
and responses are not.

This state is a TTL route pin, not conversation history. The gateway does not
read Mastra `PostgresStore`: supported chat requests already carry the portable
transcript, and coupling routing to Mastra would exclude other chat clients.
AppKit cache persistence is also preferable to a gateway-owned file or a second
expiring table because it already handles process-local reuse, project-scoped
disk fallback, and configured Lakebase/PostgreSQL storage. A consumer can still
inject a different store when its deployment needs another backend.

Response headers expose the selected concrete model, returned route model,
harness, cache source, and any `task_v3` task tier, served tier, or profiler
status without rewriting the upstream response body's model identity.

Select a model without starting the server by passing a JSON or text file, or
`-` for standard input:

```sh
dbx model-gateway --profile PROFILE --select-model-from request.json
```

## Discover models

```ts
import { createModelGatewayClient } from "@dbx-tools/shared-model-gateway";

const client = createModelGatewayClient({ baseUrl: "http://127.0.0.1:4000/" });
const models = await client.listModels({ search: "sonnet" });
```

Use `{ codex: true }` when a Codex client needs its native catalogue shape.

## Request compatibility

Requests stay on a native streaming path when the selected model supports the
client protocol. When protocols differ, the gateway translates the request and
response through Vercel AI SDK messages while preserving text, function tools,
reasoning, usage, finish reasons, streaming, and cancellation. Embeddings use a
direct Databricks embeddings route and are not translated.

The gateway rejects stateful Responses options it cannot preserve, including
`previous_response_id`, `store: true`, and `background: true`.

Explicit `temperature: null` is omitted. For Databricks models with published
models.dev metadata, unsupported temperatures are omitted and supported values
are clamped to Databricks' `0..2` range. Unknown custom endpoints keep finite
numeric temperatures unchanged.

Web-search and custom-tool requests use a direct route only when the discovered
model advertises the required capability. OpenAI model-list
`capabilities.web_search` and Codex `supports_search_tool` use that same
discovered value.

## Manage request size

The model catalogue publishes only the context, input, and output token limits
that the model catalog documents; a limit the catalog does not document is
omitted rather than estimated. Standard OpenAI entries expose them as
`context_window`, `max_input_tokens`, and `max_output_tokens`. Codex entries set
`context_window` (or `null`) and set `auto_compact_token_limit` to the
documented input limit, so Codex compacts its transcript before Databricks
would reject the request. Codex entries use Codex's own per-tool-output
`truncation_policy` and list only the input modalities Codex accepts.

The gateway does not summarize conversations, truncate tool results, or reject
requests based on its own size estimates; Databricks reports any request that
exceeds a model's limit. Before routing, the gateway removes only exact
duplicate Responses items with the same stable item or call identity and exact
duplicate tool definitions. Items with no stable identity and items whose
payloads differ remain unchanged. Successful chat responses include
normalization and duplicate-count headers under `x-dbx-tools-request-*`.

## Configure Codex

`GET /v1/models` includes Codex metadata when the request carries an
`Originator` header containing `codex` (case-insensitive), or a nonblank
`client_version` query parameter. Codex slugs prefer fully qualified Databricks
model service names.

Add `catalog=true` to either the standard or Codex request to include the
optional direct `@dbx-tools/dbx-model-catalog` record on each matched model.
The default response omits the field.

Codex merges provider models with its bundled catalogue. The gateway reserves a
separate provider priority range so bundled recommendations remain together,
then places Smart Router before the Databricks model list. Codex-specific model
ordering puts GPT models first and newer family versions before older versions.
Databricks GPT labels include the `Databricks` prefix so they remain distinct
from bundled GPT models after Codex applies its compact label formatting.

Point a Codex provider at:

```text
http://127.0.0.1:4000/v1
```

Use `wire_api = "responses"` and `supports_websockets = false`. Codex can read
the gateway token from its file:

```toml
[model_providers.Databricks.auth]
command = "/bin/cat"
args = ["/Users/me/.dbx-tools/model-gateway/token"]
```

## Configure model policy

`model` and `modelTier` set the default selection. `preferSystemModels` selects
`system.ai.*` AI Gateway services for non-exact eligible requests. An exact
serving endpoint or `system.ai.*` name still wins.

Smart Router defaults to `smartRouter: "auto"` and is advertised only after its
capability probe succeeds. Set `smartRouter: "true"` to make model discovery
fail when the router is unavailable, or `smartRouter: "false"` to disable it.
Configure `smartRouterTimeoutMs`,
`smartRouterContextTokenBudget`, `smartRouterProbeTtlMs`,
`smartRouterProbeRefreshIntervalMs`, and `smartRouterRouteTtlSeconds` to tune
transport, context, request-driven probe expiry, background probe refresh, and
turn-pinning behavior. A failed real selection immediately invalidates the
positive probe.

Use `overrides` when workspace metadata must be corrected for a specific model.
For example, disable an advertised capability that the selected gateway route
cannot use:

```ts
import { modelGateway } from "@dbx-tools/appkit-model-gateway";

modelGateway({
  overrides: [
    {
      model: "databricks-gpt-example",
      capabilities: { webSearch: false },
    },
  ],
});
```

Overrides affect routing and the OpenAI and Codex model catalogues.

## Package API

- `modelGateway()` registers the AppKit plugin.
- `gateway` handles protocol-neutral gateway requests.
- `registry` discovers and resolves workspace models.
- `router` selects a compatible route from model capabilities.
- `smartRouter` builds task context, probes availability, and calls `task_v3`.
- `transport` sends requests to Databricks model APIs.
