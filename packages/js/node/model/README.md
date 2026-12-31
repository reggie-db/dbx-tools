# @dbx-tools/model

Resolve a loose model request such as `"claude sonnet"` or select from a
catalog-owned tier such as `"fast"` to get a concrete Databricks Model Serving
endpoint in the active workspace.
`@dbx-tools/dbx-model-catalog` owns public catalog loading, workspace endpoint
listing, exact matching, provenance, and principal-scoped caching. This package
adds fuzzy ranking, routing policy, catalog-tier filtering, optional embedding
probes, and authenticated discovery of Unity Gateway-only chat services through
`/ai-gateway/mlflow/v1/models`. Service discovery uses the same workspace client,
with per-client cached inventories and bounded stale-on-error retention.

## Quick start

```ts
import { createModelClient } from "@dbx-tools/model";

await using models = await createModelClient();
const route = await models.route({ explicit: "sonnet" });
console.log(route.modelId);
```

By default, non-exact requests route to workspace serving endpoints such as
`databricks-gpt-5-6-sol`. Opt in to route Responses requests through the matching
`system.ai.*` AI Gateway service instead:

```ts
await using models = await createModelClient({ preferSystemModels: true });
const route = await models.route({ explicit: "gpt-5-6-sol", protocol: "responses" });
// route.modelId === "system.ai.gpt-5-6-sol"
```

An exact endpoint id or exact `system.ai.*` name always wins, regardless of this
preference. A model with no legacy endpoint always routes through Unity Gateway.
Its summary has `unityGatewayOnly: true` and, when the workspace lists its model
service, `unityGatewayApis`: the API types that service supports.
`policy.unityGatewayRoute(summary)` picks the model's native API first (Anthropic
Messages for Claude, Unified Responses for other chat models, embeddings for
embedding models) among those types, then Unified Responses, then Chat
Completions. A caller can pass its own protocol order instead; `route()` keeps
the requested protocol when the service supports it.

`policy.reasoningControl(summary)` reports how the model documents reasoning
control (`adaptive`, `budget` or `effort`), and
`policy.adaptAnthropicThinking(summary, body)` rewrites an Anthropic
`thinking.type: "enabled"` body to `adaptive` for an adaptive-only model.

Browser-safe request/result schemas and endpoint capability types live in
[@dbx-tools/shared-model](../../shared/model).

The package:

- Projects catalog-owned effective endpoints into a stable dbx-tools summary
  augmented with the matching direct catalog record.
- Separates chat and embedding endpoints through catalog type and serving-task
  metadata, and consumes catalog-owned tier membership without recreating it.
- Resolves loose user input such as `"sonnet"` or `"chat fast"` to a concrete
  endpoint id.
- Restricts selection to an exact catalog tier when callers request one.
- Supports `requiresTools` filtering so callers select only
  endpoints verified for a complete function-call and result-replay round-trip.
- Supports `requiresForcedToolChoice` for requests that force a tool call; it
  excludes endpoints whose catalog record sets `forced_tool_choice: false` from
  selection and AI Decide, and keeps endpoints whose value is unknown.
- Supports structured-output filtering and quality, speed, or cost optimization;
  speed-sensitive selection prefers non-reasoning endpoints before comparing
  live profile speed scores.
- Uses the catalog-owned workspace cache, including workspace/principal
  isolation, refresh coalescing, persistence, and stale-on-error behavior.
- Builds the invocations URL and mints per-request auth headers for callers that
  issue their own OpenAI-shaped HTTP requests.
- Returns direct `@dbx-tools/dbx-model-catalog` records for lifecycle,
  documented capabilities, modalities, reasoning, latency, rankings, rate
  limits, and pricing. The catalog client is the source of truth for endpoint
  availability, public enrichment, and runtime capabilities.
- Provides a small static fallback floor for local tools and degraded workspace
  access.

## Use with AppKit Model Serving

Use native AppKit's Model Serving plugin when you already know the endpoint
alias you want. It gives you authenticated invoke/stream routes,
OBO execution, generated endpoint types, request-body filtering, and frontend
hooks.

Use this package before or beside that layer when the hard part is choosing the
endpoint:

- Resolve loose human input such as `"sonnet"` or `"fast"` against the live
  workspace catalogue.
- Select from catalog-owned objective tiers without copying their names,
  ordering, guidance, or membership into dbx-tools.
- Select embedding endpoints through catalog type or exact serving-task metadata.
- Build model pickers and debug routes from a cached, enriched endpoint list.
- Keep local agents and CLIs working with a static fallback when catalogue
  access is unavailable.

## Route requests

```ts
import { createModelClient } from "@dbx-tools/model";

await using models = await createModelClient({
  auth: { profile: "DEFAULT" },
  cacheTtlMs: 60_000,
});

const route = await models.route({
  explicit: "gpt",
  protocol: "responses",
});

const response = await fetch(route.url, {
  method: "POST",
  headers: { ...route.headers, "content-type": "application/json" },
  body: JSON.stringify({ model: route.modelId, input: "Hello" }),
});
```

`createModelClient()` is the portable auth-backed facade used by Node clients.
It owns one asynchronous catalog client, refreshes once after an unmatched
fuzzy request, resolves routes, returns complete authentication headers, and
returns the matching direct catalog record. By default, discovery queries embedding
endpoints to measure vector dimensions. Use `models.listModels(false, { measureEmbeddingDimensions: false })`
for metadata-only discovery without inference requests. Set `includeModelServices: false`
to read only the serving endpoint inventory. For background discovery, set
`modelServiceTimeoutMs` to allow more than the default 15 seconds for an
uncached Unity Gateway listing. Close the client explicitly or use
`await using` so in-flight catalog refreshes are drained. Its
portable `@dbx-tools/model/python` entrypoint excludes the AppKit catalogue
wrapper while reusing the same pure ranking and policy implementation.

## Select one model

```ts
import { createWorkspaceClient } from "@databricks/appkit";
import { createModelCatalogClient } from "@dbx-tools/dbx-model-catalog";
import { modelCatalog, resolve } from "@dbx-tools/model";

const client = createWorkspaceClient();
const host = await client.getHost();
await using catalog = await createModelCatalogClient(undefined, {
  modelServingClient: modelCatalog.modelServingClientOption(client, host),
});

const selected = await resolve.selectModel(catalog, {
  explicit: "claude sonnet",
});

console.log(selected.modelId, selected.source);
```

`selectModel()` is the high-level helper for agents and CLIs. It reads the live
catalogue, applies fuzzy matching when an explicit string is present, then
returns a single `modelId` plus a source label explaining why that endpoint won.
Set `liveOnly: true` for an unpinned production default that must select the
highest-ranked available endpoint and must not fall through to an
offline static id when the catalogue has no match.
With no explicit id or tier, automatic selection prefers the highest-ranked
compatible live chat model.

The `source` label is useful for logs and debug UIs. It distinguishes explicit
matches from catalog-tier selection, environment defaults, and fallback results,
so operators can tell whether a request used the intended model policy.

## Select with AI Decide

Use `selectWithAiDecide()` when the caller has AI SDK `ModelMessage[]` input and
a set of workspace-accessible endpoints with known invocation routes. AI SDK
callers pass their messages directly without a wire-protocol conversion.

The package's in-repo caller is `AiDecideRouterService` in
[@dbx-tools/appkit-model-gateway](../appkit-model-gateway). The gateway uses it
for `ai-decide-*` requests on its HTTP routes, and the Mastra integration
([@dbx-tools/appkit-mastra](../appkit-mastra)) uses it for AI Decide-routed
agent runs. That service owns session affinity, upgrade floors, failover
ordering, fail-open, and decision records. Call `selectWithAiDecide()` directly
only when none of those are needed.

```ts
import { selectWithAiDecide } from "@dbx-tools/model";

const selected = await selectWithAiDecide({
  client,
  context: {
    messages: [
      { role: "user", content: "Keep the existing storage format." },
      {
        role: "user",
        content: "Refactor the session cache without changing its public API.",
      },
    ],
    currentModel: "databricks-gpt-6-1-sol",
    currentReasoningEffort: "high",
    inputUpperBoundTokens: 12_000,
    expectedOutputTokens: 4_000,
  },
  candidates: endpoints.map((endpoint) => ({
    endpoint,
    route: {
      id: "responses",
      description: "Direct Databricks Responses transport.",
    },
  })),
  objective: "advanced",
  modelTierDefinitions: selectionFeed.selection?.definitions,
  requirements: { requiresTools: true },
  signal,
});

console.log(
  selected.endpoint.name,
  selected.reasoningEffort,
  selected.route.id,
  selected.observation.confidence,
);
```

The selector creates a bounded, disposable projection from validated messages.
It omits provider metadata and file bytes, bounds text and tool results by UTF-8
bytes, and leaves the caller's messages unchanged. The projection exists only
for routing. Callers can supply `context.referencedData` as readonly
`AiDecideRoutingMessage[]` when the request names tasks, issues, or documents.
These excerpts appear separately as untrusted referenced data so their scope,
constraints, and acceptance criteria inform routing without replacing the
current request. The selector retains up to eight excerpts, initially bounded
to 1,600 UTF-8 bytes each, and compacts them before candidate metadata when the
combined request exceeds its budget.

The Databricks decision-model adapter maps AI SDK text and JSON state to AI
Decide v2 content parts, maps AI SDK Boolean questions to Databricks `noul`,
and validates choice and score responses through `experimental_decide`. The
selector sets `maxRetries: 0`, enforces the documented combined 32 KiB UTF-8
budget, and makes one physical router call.

The selector filters hard incompatibilities before building a family,
catalog-tier, and caller-route ladder. The catalog owns tier definitions and
membership. Fast ranks representatives by speed first, and Economy by cost first. The
selector also considers catalog quality profiles,
matching-domain rankings and task benchmarks, release/update dates, measured
speed, and prices. Model version numbers do not substitute for quality evidence.
Useful nondominated tradeoffs fill remaining slots after family/tier coverage
and current-model affinity.

The default ceiling is 24 candidates, configurable through `maxCandidates`.
The menu is also bounded by 255 model/effort choices and the 32 KiB input
budget. Compaction trims history, descriptions, excessive evidence, tier use
cases and descriptions, and then lowest-priority tail candidates if necessary.
It retains all reasoning efforts for each remaining model. Candidate
descriptions retain available catalog pricing and cache rates, dated rankings
and latency, capabilities, and separate input, output, and context limits.
Missing optional metadata remains absent.

Callers can attach an `AiDecideRecentActivity` snapshot to a candidate. The
process-local `AiDecideActivityTracker` keeps minute buckets for a bounded
five-minute window and reports completed calls, failures, and counts by HTTP
status. Its snapshot accepts one model identity or a list of profile-scoped
identities for one canonical model. AI Decide uses this temporary evidence to distribute otherwise close
choices and avoid recently rate-limited or failing candidates. It does not
replace capability or correctness requirements and is not durable model
quality metadata.

The objective is `automatic` or a current catalog `Tier`. Automatic
routing considers all eligible tiers and supplies their catalog descriptions
and `use_cases`; a tier objective restricts candidates to exact members and
includes that tier's description, use cases, rule, and fallback rule as
guidance. Each choice represents a concrete model, a supported reasoning effort
when one is available, and a caller-owned route. When probabilities are present,
the selector sums support across every offered route and effort for each
canonical endpoint name, then picks the highest-probability combination within
the winning model. Availability alternatives follow the same model-first order.
Without probabilities, the service's original choice is retained.

For uncertain decisions, the selector compares the top two aggregate models and
prefers the higher measured public capability level. `modelCapabilityLevel`
reads revision 1 of the catalog's scored intelligence evidence. A measured zero
is distinct from unknown. Ties, missing or unusable measurements and older
feeds leave the probability winner unchanged. Neither scoped tier membership
nor speed, price, reasoning effort or display order sets a capability level.
The rule applies when the probability gap is within
`probabilityMargin` or service confidence is below `confidenceThreshold`. It
cannot introduce an unoffered model or leave the requested catalog tier.
`AiDecideUncertaintyPolicySchema` in `@dbx-tools/shared-model` owns defaults,
validation, and environment metadata; callers pass the resolved policy through
`uncertaintyPolicy`. Set both thresholds to zero to disable this preference:

```ts
import { AiDecideUncertaintyPolicySchema } from "@dbx-tools/shared-model";

const uncertaintyPolicy = AiDecideUncertaintyPolicySchema.parse({
  probabilityMargin: 0,
  confidenceThreshold: 0,
});
// Pass uncertaintyPolicy to selectWithAiDecide alongside context and candidates.
```

The observation includes the resolved `selectedModel`, `reasoningEffort`, and
`route`, the service's `rawSelection`, aggregate probabilities, service-reported
confidence, an optional service explanation, and separate preparation and router
timings. `uncertaintyReason` records a policy intervention. Confidence describes
support for the assessment and does not measure task success.

Planning guidance favors eligible Advanced or Frontier models with enough
reasoning effort to discover scope, dependencies, risks, and verification
criteria. Selection still considers the actual planning work and requested
tier; planning does not impose an unconditional minimum tier.

Pass the current model and optional `currentReasoningEffort` in the routing
context when available. The selector prompts AI Decide to retain a sufficient
current combination for cache reuse and behavioral continuity; task difficulty
and availability can still justify a switch.

Pass the active request signal to propagate cancellation. The selector also
applies a bounded timeout to the AI Decide request. Use `validateSelection` when
the caller must confirm the selected model and route against a fresh registry
read before inference.

## Build a model picker

```ts
import { resolve } from "@dbx-tools/model";

const ranked = await resolve.searchModels(catalog, {
  search: "opus",
  modelTier: "frontier",
  requiresTools: true,
  limit: 5,
});
```

Use `searchModels()` for UI pickers and debug routes. It returns ranked models
with match scores and endpoint summaries, using the same fuzzy threshold and
catalog-tier membership as `selectModel()`. Capability filtering, fuzzy
scoring, family-version order, and variant preference are implemented directly
in this package and require no native binding.

Filter before ranking when a caller needs a specific runtime shape. For example,
select the best 1,024-dimensional embedding endpoint:

```ts
const [embedding] = await resolve.searchModels(catalog, {
  task: "llm/v1/embeddings",
  dimension: 1024,
  limit: 1,
});
```

Search filters compose: use `name` for an exact endpoint, `search` for fuzzy
name and label matching, `modelTier` for exact catalog membership, `task` for
an exact serving task, `dimension` or `minDimension`/`maxDimension` for
embedding shape, `reasoningEffort` for supported reasoning levels, and
`requiresTools` for complete tool-call support.

## Work with a held catalogue

When you already have endpoint summaries, use the pure resolver functions from
`selection` and `modelCatalog` without another workspace call:

```ts
import { createModelCatalogClient } from "@dbx-tools/dbx-model-catalog";
import { modelCatalog, selection } from "@dbx-tools/model";

await using catalog = await createModelCatalogClient(undefined, {
  modelServingClient: modelCatalog.modelServingClientOption(client, host),
});
const endpoints = await modelCatalog.loadServingEndpointSummaries(catalog);
const ranked = selection.lookupModels(endpoints, { search: "sonnet", limit: 3 });
const picked = selection.resolveModel(endpoints, {
  explicit: "claude sonnet",
  modelTier: "advanced",
  requiresTools: true,
});
```

Tier membership is exact. A tier request does not fall through to a different
tier, and unavailable membership fails instead of reconstructing catalog
policy locally. Embedding endpoints are selected through catalog type or
serving-task metadata rather than a chat tier.

## Own the catalog lifecycle

```ts
import { createModelCatalogClient } from "@dbx-tools/dbx-model-catalog";
import { modelCatalog } from "@dbx-tools/model";

await using catalog = await createModelCatalogClient(undefined, {
  modelServingClient: modelCatalog.modelServingClientOption(client, host),
  workspaceCache: { refreshAfterMs: 5 * 60_000 },
});
const endpoints = await modelCatalog.loadServingEndpointSummaries(catalog);
await catalog.refreshWorkspace();
await catalog.evictWorkspace();
```

The catalog client owns endpoint normalization, exact public matching,
workspace/principal cache identity, persistence, refresh, stale fallback, and
eviction. `loadServingEndpointSummaries()` only projects the effective catalog
into dbx-tools selection summaries. Pass the workspace client as its second
argument and enable `measureEmbeddingDimensions` only when dimensions are needed.

## Fuzzy resolve endpoint names

```ts
const matches = modelCatalog.searchServingEndpoints("claude sonnet", endpoints, {
  threshold: 0.35,
});

const endpointName = modelCatalog.resolveModelId("sonnet", endpoints);
```

Fuzzy matching is intentionally a server concern because it depends on the live
workspace catalogue and may re-list on misses. Disable it in callers that require
exact endpoint ids.

## Call an endpoint directly

```ts
import { invoke } from "@dbx-tools/model";

const response = await fetch(invoke.invocationsUrl(host, endpointId), {
  method: "POST",
  headers: { ...(await invoke.authHeaders(client)), "content-type": "application/json" },
  body: JSON.stringify({ messages }),
});
```

Use `invoke` when you need to issue your own request against a serving endpoint
with an OpenAI-shaped body, such as from a proxy, a passthrough route, or a
streaming client, rather than the SDK's typed `servingEndpoints.query`. Mint
`authHeaders()` per request: the SDK refreshes the underlying token as it nears
expiry, so you never track lifetimes yourself.

Every serving path this repo talks to is a constant here, with a matching URL
builder: `INVOCATIONS_SUFFIX` / `invocationsUrl()`, `RESPONSES_PATH` /
`responsesUrl()`, `OPEN_RESPONSES_PATH` / `openResponsesUrl()`, and
`CHAT_COMPLETIONS_PATH` / `chatCompletionsUrl()`. Import one instead of writing a
`/serving-endpoints/...` literal in a consumer: which path a model can accept is
a property of the model (see `isResponsesOnly()` and `responsesUpstreamUrl()`),
so a hard-coded string in one package silently diverges when that routing
changes. `isResponsesOnly()` covers Codex and GPT 5.4+ endpoints, which reject
tool-bearing Chat Completions, while keeping GPT-OSS on its supported Chat path.
The TypeScript helper applies this policy so every Node consumer shares one version
threshold without loading a native library.

## Read published catalog records

```ts
import {
  estimateModelTokenPrice,
  modelCatalogRecordFor,
  modelLatencyFor,
  modelRankingsFor,
  modelRateLimitsFor,
} from "@dbx-tools/model";

const endpoint = endpoints[0];
const record = modelCatalogRecordFor(endpoint);
const limits = modelRateLimitsFor(endpoint);
const latency = modelLatencyFor(endpoint);
const rankings = modelRankingsFor(endpoint);
const estimate = estimateModelTokenPrice(endpoint, {
  inputTokens: 1_000_000,
  outputTokens: 500_000,
});

record?.capabilities.responses;
record?.status;
latency?.score;
latency?.measurements.output_tokens_per_second;
rankings?.[0]?.rank;
limits?.input_tokens_per_minute;
```

Catalog records arrive asynchronously from the consumer-owned catalog client or
on an enriched endpoint summary. `modelCatalogRecordFor()` returns that record
without translating it into a dbx-tools-owned shape, and the field helpers read
the same nested catalog values. Tests that require deterministic catalog data
use committed schema-v16 fixture files rather than an npm-bundled snapshot.

`latency.score` is the catalog's normalized response time in milliseconds, so
lower values are faster. `rankings` preserves each published source ranking,
metric, confidence bounds, observations, variant, and source links. Token-price
estimation reads the catalog's `average_price.DBU.rates` directly and applies
the caller's DBU-to-currency conversion when supplied.

Native web-search capability starts with the documented model set. Later
versions in the same hosted foundation-model family inherit the capability by
`versionTuple`. GPT-OSS models never inherit native web search. Custom and
external endpoint names also don't inherit because digits in those names aren't
treated as model versions.

The model gateway can override a discovered capability for routing. Use that
override to disable web search when a workspace route does not support a
capability documented by the catalog.

## Use static fallbacks

```ts
import { fallback } from "@dbx-tools/model";

const modelId = fallback.FALLBACK_MODEL_IDS[0];
```

The fallback floor gives agents and local scripts a stable answer when a
workspace cannot list endpoints. Prefer live catalogue resolution for production
policy decisions. It deliberately contains no catalog-tier membership or
ordering. Use fallbacks only when live resolution is unavailable.

## Modules

- `resolve` - high-level `selectModel`, TypeScript-ranked search, and
  catalogue-held resolver functions.
- `modelCatalog` - catalog transport adaptation, effective-summary projection,
  optional embedding probes, fuzzy search, and endpoint-id resolution.
- `invoke` - serving-path constants, URL construction, and per-request auth
  headers for calling an endpoint over raw HTTP.
- `metadata` - direct record helpers, local newer-version policy, token-price
  estimation, and locally learned reasoning ladders.
- `modelClient` - portable authentication-aware discovery, selection, routing,
  profile, and catalog facade.
- `policy` - family, serving-protocol, tool, and reasoning-effort policy.
- `fallback` - generic static fallback model ids for non-grouped degraded
  resolution.

The AppKit-Mastra integration uses this package through
[@dbx-tools/appkit-mastra](../appkit-mastra).

## Operational events

`ModelEvents` publishes the `ModelEventSchema` contract from `@dbx-tools/shared-model`.
A request ID identifies one logical inference. Numbered attempts identify the concrete
model and zero-based profile, including retries. Compare consecutive attempts, not
the requested selector and served model, to identify a fallback. `request.completed`
measures dispatch; `request.terminal` measures delivery. `observeModelUsage` reads
only as the caller consumes a response. Cache tokens are included in input and
reasoning in output. Missing counts are unknown, not zero.

Subscribers receive an initial snapshot and run outside the request path. A subscriber
that falls more than 32 events behind receives a gap and disconnects. Events are not
persisted or replayed by the publisher.
