# @dbx-tools/model

Resolve a loose model request such as `"claude sonnet"` or `"chat-fast"` to a
concrete Databricks Model Serving endpoint in the active workspace.
`@dbx-tools/dbx-model-catalog` owns public catalog loading, workspace endpoint
listing, exact matching, provenance, and principal-scoped caching. This package
adds model classes, fuzzy ranking, routing policy, and optional embedding probes.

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
preference.

Browser-safe request/result schemas and endpoint classification types live in
[@dbx-tools/shared-model](../../shared/model).

The package:

- Projects catalog-owned effective endpoints into a stable dbx-tools summary
  augmented with the matching direct catalog record.
- Classifies endpoints into chat-thinking, chat-balanced, chat-fast, and
  embedding classes using Foundation Model API scores and family heuristics.
- Resolves loose user input such as `"sonnet"` or `"chat fast"` to a concrete
  endpoint id.
- Supports class ceilings so callers can ask for a capability band without
  accidentally escalating to a larger model.
- Supports `requiresTools` filtering so callers select only
  endpoints verified for a complete function-call and result-replay round-trip.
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
- Group endpoints into capability classes like `chat-thinking`, `chat-balanced`,
  `chat-fast`, and `embedding`.
- Enforce class ceilings so a caller can degrade to smaller models without
  escalating to a larger one.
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
returns the matching direct catalog record. Close it explicitly or use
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
With no explicit id or class, automatic selection prefers the highest-ranked
live GPT family member, then falls back to the highest-ranked live chat model.

The `source` label is useful for logs and debug UIs. It distinguishes explicit
matches from class-based selection, environment defaults, and fallback results,
so operators can tell whether a request used the intended model policy.

## Select with AI Decide

Use `selectWithAiDecide()` when the caller has AI SDK `ModelMessage[]` input and
a set of workspace-accessible endpoints with known invocation routes. Native AI
SDK and OpenCode callers pass their messages directly without a wire-protocol
conversion.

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
for routing.

The Databricks decision-model adapter maps AI SDK text and JSON state to AI
Decide v2 content parts, maps AI SDK Boolean questions to Databricks `noul`,
and validates choice and score responses through `experimental_decide`. The
selector sets `maxRetries: 0`, enforces the documented combined 32 KiB UTF-8
budget, and makes one physical router call.

The selector filters hard incompatibilities before building a family, catalog
class, and caller-route ladder. Catalog summaries derive classes only from
published quality-score quantiles; unscored names do not supply a class.
Callers can also supply explicit classes. The objective ranks representatives using
catalog quality profiles, matching-domain rankings and task benchmarks,
release/update dates, measured speed, and prices. Model version numbers do not
substitute for quality evidence. Useful nondominated tradeoffs fill remaining
slots after family/class coverage and current-model affinity.

The default ceiling is 24 candidates, configurable through `maxCandidates`.
The menu is also bounded by 255 model/effort choices and the 32 KiB input
budget. Compaction trims history, descriptions, excessive evidence, and then
lowest-priority tail candidates if necessary. It retains all reasoning efforts
for each remaining model. Candidate descriptions retain available catalog
pricing and cache rates, dated rankings and latency, capabilities, and separate
input, output, and context limits. Missing optional metadata remains absent.

Callers can attach an `AiDecideRecentActivity` snapshot to a candidate. The
process-local `AiDecideActivityTracker` keeps minute buckets for a bounded
five-minute window and reports completed calls, failures, and counts by HTTP
status. AI Decide uses this temporary evidence to distribute otherwise close
choices and avoid recently rate-limited or failing candidates. It does not
replace capability or correctness requirements and is not durable model
quality metadata.

Objectives are `automatic`, `maximum`, `advanced`, `fast`, and `economy`. Each
choice represents a concrete model, a supported reasoning effort when one is
available, and a caller-owned route. The result includes the validated
combination, service-reported confidence, an optional service explanation, and
separate preparation and router timings. Confidence describes support for the
service assessment and does not measure task success.

Pass the active request signal to propagate cancellation. The selector also
applies a bounded timeout to the AI Decide request. Use `validateSelection` when
the caller must confirm the selected model and route against a fresh registry
read before inference.

## Build a model picker

```ts
import { resolve } from "@dbx-tools/model";

const ranked = await resolve.searchModels(catalog, {
  search: "opus",
  modelClass: "chat-thinking",
  requiresTools: true,
  limit: 5,
});
```

Use `searchModels()` for UI pickers and debug routes. It returns ranked models
with match scores and endpoint summaries, using the same fuzzy threshold and
class ceiling logic as `selectModel()`. Classification, fuzzy scoring,
family-version order, and variant preference are implemented directly in this
package and require no native binding.

Filter before ranking when a caller needs a specific runtime shape. For example,
select the best 1,024-dimensional embedding endpoint:

```ts
const [embedding] = await resolve.searchModels(catalog, {
  modelClass: "embedding",
  dimension: 1024,
  limit: 1,
});
```

Search filters compose: use `name` for an exact endpoint, `search` for fuzzy
name and label matching, `modelClass` for class-aware ranking, `task` for an
exact serving task, `dimension` or `minDimension`/`maxDimension` for embedding
shape, `reasoningEffort` for supported reasoning levels, and `requiresTools`
for complete tool-call support.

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
  modelClass: "chat-balanced",
  requiresTools: true,
});
```

The class acts as a ceiling. `chat-balanced` may fall back to `chat-fast`, but
does not escalate to `chat-thinking`. Embedding endpoints are considered only
when the requested class is `embedding`.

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
limits?.itpm;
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
import { classes, fallback } from "@dbx-tools/model";
import { model } from "@dbx-tools/shared-model";

const cls = classes.parseModelClass("chat-fast") ?? model.ModelClass.ChatFast;
const modelId = fallback.modelsForClass(cls)[0];
```

The fallback floor gives agents and local scripts a stable answer when a
workspace cannot list endpoints. Prefer live catalogue resolution for production
policy decisions. Use fallbacks only when live resolution is unavailable.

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
- `classes` - model-class parsing, ordering, and class-ceiling helpers.
- `policy` - family, serving-protocol, tool, and reasoning-effort policy.
- `fallback` - static fallback model ids per class.

The AppKit-Mastra integration uses this package through
[@dbx-tools/appkit-mastra](../appkit-mastra).
