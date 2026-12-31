# @dbx-tools/appkit-model-gateway

Expose models in a Databricks workspace through OpenAI Responses, OpenAI Chat
Completions, Anthropic Messages, embeddings, and Codex-compatible APIs. The
gateway discovers the workspace catalogue, resolves each request to a concrete
model, and owns every routing decision: virtual models, AI Decide, Smart
Router, fallback chains, failover, and rate-limit cooldowns.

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
services that have no legacy Model Serving endpoint. A model available only in
a fallback profile routes directly to that profile. Requests try the profiles
that advertise the selected model in declaration order; see
[Failover and rate limits](#failover-and-rate-limits).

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
| `ai-functions`            | Read + Write | Only AI Decide (`/api/2.0/ai-functions/ai-decide`).                                                                                                                                                                                      |

Inference is a `POST`, and a `Read` scope rejects every `POST` with HTTP 403
(`Provided access token has scope(s) [model-serving:read] that cannot send a
POST request to this endpoint`). `model-serving-inference` alone is not enough:
Databricks checks the shared `/serving-endpoints/...` routes against
`model-serving`, not `model-serving-inference`. `model-serving` with write
access also allows endpoint management; no narrower scope covers those routes.
Fallback profiles contribute to discovery and inference, so they need the same
`model-serving` and `ai-gateway` access. Scope changes on an existing token can
take a few minutes to take effect.

Model naming follows these rules. `system.ai.*` services are preferred for
Responses requests, including Codex traffic, when the request does not name an
exact model and `preferSystemModels` is enabled. An exact endpoint id or
`system.ai.*` name always wins.

Models available only through Unity Gateway use
the model's native API on `/ai-gateway`, among the API types its service lists:
Anthropic Messages (`/ai-gateway/anthropic/v1/messages`) for Claude, Unified
Responses (`/ai-gateway/mlflow/v1/responses`) for other chat models, else Chat
Completions (`/ai-gateway/mlflow/v1/chat/completions`). A client that speaks that
API passes through; other clients are translated onto it, so Codex reaches a
gateway-only Claude through Anthropic Messages. Claude on Unified Responses
rejects forced tool choice, structured output and web search, and drops custom
tools and reasoning items. The upstream request uses the canonical
`system.ai.*` name.

Documented model limits from the catalog apply on every route. A request
forces a tool call when its `tool_choice` is `required`, Anthropic `any`, a
named function, custom or Anthropic tool, or `allowed_tools` with mode
`required`. A forced request never reaches a model whose catalog record sets
`forced_tool_choice: false`; those models reject a forced choice, or ignore it
and can stream without end (GLM 5.x):

- A named model answers 400 with a `tool_choice` error that names the model.
  The same request with `tool_choice: "auto"` works.
- A tier or the default model resolves to a member that accepts a forced
  choice, and answers 400 only when no member does.
- A fallback chain skips the member, and answers 400 with
  `no_compatible_model` when every member is skipped.
- Smart Router and AI Decide leave the model out of their candidates, and AI
  Decide never fails open to it.

`auto`, `none`, `allowed_tools` with mode `auto`, requests without tools, and
models whose value is `true` or missing are unaffected. Translated requests
forward `tool_choice` and `allowed_tools` to the upstream model.

On a model
documented as adaptive-thinking only, Anthropic `thinking.type: "enabled"`
becomes `adaptive` (the effort stays in `output_config.effort`), and a
translated request's reasoning effort reaches Claude as adaptive thinking with
that effort.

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

## Virtual models

The gateway lists virtual models next to concrete endpoints. A request names a
virtual model in its `model` field; the gateway resolves it to one or more
concrete candidates.

| Model id                                                                          | Routing                                                                | Listed when                                                                           |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `smart-router`                                                                    | Databricks Smart Router chooses one chat model for each subagent task. | Smart Router mode is `auto` and its capability probe succeeds, or the mode is `true`. |
| `ai-decide-auto`                                                                  | AI Decide chooses across every eligible catalog tier.                  | AI Decide mode is not `false` and at least two compatible endpoints exist.            |
| `ai-decide-frontier`, `ai-decide-advanced`, `ai-decide-fast`, `ai-decide-economy` | AI Decide chooses only among members of that catalog tier.             | The tier has at least one eligible member.                                            |
| Each name from `fallbackChain`                                                    | Tries the ordered members, moving on after a failure.                  | Always, when configured.                                                              |

Select a virtual model by setting `model` to its id. Ids are case-insensitive,
and `dbx/` or `databricks/` may prefix them. Omit `model` and send the
`x-dbx-tools-model-tier` header with a catalog tier (`frontier`, `advanced`,
`fast`, or `economy`) to choose the best concrete model in that tier without
AI Decide. Sending both a model and a tier header is a 400 error.

Fallback chains are declared with the repeatable `--fallback-chain` option. Each
declaration is `name:member1,member2`. Members use the same fuzzy matching as
ordinary model names, and a chain needs at least two members:

```sh
dbx model-gateway \
  --profile PRIMARY-PROFILE \
  --profile FALLBACK-PROFILE \
  --fallback-chain code:gpt-6.1,gpt6,gpt5.6 \
  --fallback-chain quick:gpt6,gpt5.6
```

Discovery advertises only capabilities, input modalities, and reasoning efforts
that every chain member supports. Context and token limits use the smallest
documented value; a field is omitted when any member does not document it.
Chain names may carry a provider, such as `databricks/gpt-code:model-1,model-2`.
The provider names the virtual model only. It does not change the members or
the profiles. Chain responses identify the concrete model in
`x-dbx-tools-selected-model` and the chain name in `x-dbx-tools-fallback-chain`.

## AI Decide

Select `ai-decide-*` to let the Databricks AI Decide service choose a concrete
endpoint and a reasoning effort for each decision. The gateway:

1. Builds candidates from the live model registry and removes models that
   cannot serve the request.
2. Sends one AI Decide request. Chat, Anthropic, and Responses requests are
   decoded once into AI SDK messages. AI Decide receives a bounded projection of
   those messages, which is discarded after selection and never sent as
   inference input.
3. Checks the returned choice against a fresh registry read.
4. Applies the selected reasoning effort and sends the original request to the
   selected model.

AI Decide routes only when at least two distinct compatible endpoints are
available. The tier restricts which members may be chosen. Catalog tier
descriptions and use cases are part of the AI Decide request, within its budget.
Only AI Decide inference loads the selection feed.

### Affinity

`aiDecideAffinity` controls how long a decision is reused.

| Mode      | Behavior                                                                                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `session` | Default. Reuse the model and effort until the model is unavailable, an upgrade floor applies, or the session expires after `aiDecideSessionTtlMs` (2 hours) without use. |
| `turn`    | Decide again when a new logical user message starts. Reuse the decision for requests within the same turn.                                                               |
| `request` | Decide on every request.                                                                                                                                                 |

A session is identified by the first of these values present: the
`x-dbx-tools-session-id`, `x-claude-code-session-id`, `session-id`, or
`session_id` headers; the turn session in `x-codex-turn-metadata`; the
`x-mastra-thread-id` header; the Responses `prompt_cache_key` field; or the
Anthropic `metadata.user_id` field. Without any of these, the gateway derives a
hash from the system prompt and first user message. Hashed sessions are not
addressable through the session routes, so the response omits
`x-dbx-tools-ai-decide-session` for them.

### Upgrades

An upgrade raises the minimum capability for the rest of a session. It never
lowers it. The upgrade can be requested in either of two ways:

- The `request_model_upgrade` client tool, which takes `{ "reason": "..." }`.
  Mastra offers it on AI Decide-routed runs.
- `POST /v1/ai-decide/sessions/:sessionId/upgrade` with the same body, for other
  clients.

The next routed request in the session must use a model with a strictly higher
measured capability level on the catalog scale. The model that requested the
upgrade is excluded from that pool. One upgrade applies per turn; a second
request in the same turn returns HTTP 409. The floor persists for later turns of
the session. Its status is `pending` until a routed request uses it, then
`applied`. A request for a session without an AI Decide route is rejected.

### Decision records

Each new decision, replan, and upgrade-driven decision has an identifier in the
`x-dbx-tools-ai-decide-decision` response header. Read the record from
`GET /v1/ai-decide/decisions/:decisionId`. The record is scoped to the calling
principal and contains:

- `tier`, `source` (`router`, `affinity`, `replan`, `upgrade`, or `fallback`),
  and the selected endpoint and effort.
- `rawSelection`, the unmodified choice from the service. When the choice
  differs from the selected model, `uncertaintyReason` and `probabilities`
  explain the change. The uncertainty policy then uses the highest aggregate
  probability model.
- `confidence`, `explanation`, and `alternatives` when the service returns them.
- `decisionService` (`ai-decide-v2`) for successful service calls; distinct from
  optional `decisionModel`, the upstream-reported model used to decide. `usage`
  contains only reported decision token counts, with a total summed from input
  and output when both are known. Missing upstream identity and counts stay
  absent. These counts belong to the originating decision; affinity reuse does
  not make a new decision charge. A fail-open fallback has no decision-service
  identity or decision token usage.
- `preparationMs` and `routerMs`, measured candidate-preparation and router-call
  time. Token estimates inside `presented` describe the routed conversation,
  not AI Decide billing or usage.
- `presented`, the exact context sent to AI Decide.
- `decidedAt`, when the record was made.

The full view omits the chat content AI Decide was shown, `current_request` and
`conversation_context` inside `presented.state`, unless the request adds
`?messages=true`. The default is `messages=false`; any other value returns
HTTP 400. Everything else in the record is unchanged. The shared client passes
`{ messages: true }` as the third argument of `aiDecideDecision()` and
`aiDecideSession()`.

Both record routes expand JSON held in string values into objects, at any
depth, so each `choice_N` criterion in `presented.questions.selection` reads as
`{ "candidate": ..., "reasoning_effort": ... }`. A full record is therefore
for reading, not a valid AI Decide request body; parse it with
`AiDecideDecisionRecordSchema` or `AiDecideSessionRecordSchema` from
`@dbx-tools/shared-model-gateway`, which the shared client uses.

Add `?view=summary` to either record route to receive only the display-safe
fields in `AiDecideDecisionSummarySchema` from `@dbx-tools/shared-model-gateway`:
`decisionId`, `decidedAt`, `tier`, `source`, `selectedModel`, `reasoningEffort`,
`confidence`, `probabilities`, `uncertaintyReason`, `decisionService`,
`decisionModel`, `usage`, `preparationMs`, and `routerMs`. A summary never
contains `presented`, `explanation`, or `alternatives`, which contain or
paraphrase the prompt; on the session route this applies to affinities too. The
default view, `view=full`, is the complete record, and any other value returns
HTTP 400. Both routes require the gateway's normal authentication. The shared
client exposes `aiDecideDecisionSummary()` and `aiDecideSessionSummary()`.

Records are held in process memory and are not shared between replicas. They
expire after `aiDecideDecisionTtlMs` (24 hours by default), and each session keeps
its most recent `aiDecideDecisionsPerSession` (50) records. An unknown or expired
id returns HTTP 404. `GET /v1/ai-decide/sessions/:sessionId` returns the
session's affinities, upgrade floor, and retained decisions, newest first.

### Failures and fail-open

Each request may make up to `aiDecideMaxDecisions` (2) decisions. The second
decision follows a failure of the first decision's alternatives. Every
decision shares the `aiDecideTimeoutMs` (10 seconds) budget across the profiles
it tries.

When AI Decide fails and `aiDecideFailOpen` is `true` (default), the request uses
the tier's default model, and `x-dbx-tools-ai-decide-source` is `fallback`. With
`false`, the request fails.

AI Decide responses carry `x-dbx-tools-ai-decide-model` (the concrete model),
`x-dbx-tools-ai-decide-source`, `x-dbx-tools-ai-decide-decision`, and, when the
service returns one, `x-dbx-tools-ai-decide-confidence`. Successful decisions
also carry `x-dbx-tools-ai-decide-service`; the optional
`x-dbx-tools-ai-decide-decision-model`, `x-dbx-tools-ai-decide-input-tokens`,
`x-dbx-tools-ai-decide-output-tokens`, and `x-dbx-tools-ai-decide-total-tokens`
carry only available upstream metadata. The same reported-metadata headers
appear on `GET /v1/ai-decide/decisions/:decisionId`. They are available before
streaming output starts.

## Smart Router

Select the virtual `smart-router` model from any supported chat protocol:

```json
{
  "model": "smart-router",
  "input": "Refactor the authorization layer across the repository"
}
```

Each selection sends bounded task context to Databricks
`/ai-gateway/routing/v1/routes:select`. The context comes from the latest user
instruction, which is capped at `smartRouterInstructionMaxChars` (8,192
characters), and is limited to `smartRouterContextTokenBudget` (4,096 `o200k_base`
tokens). Credentials, tool schemas, and tool arguments are excluded. OpenAI-shaped
requests use the `codex` harness policy, and Anthropic Messages use `claude`.
The selected model must be one of the offered, protocol-compatible live models.
The gateway has no local classifier and no fallback selector of its own.

The router name is `smartRouterName` (default `stable`), sent as
`route_selector.router_name`. `smartRouterPolicyVersion` adds a policy version
when set.

Explicit concrete models and model-tier headers always win over Smart Router.
The same `smart-router` id works with Responses, Chat Completions, Anthropic
Messages, and Codex-compatible Responses traffic. Embeddings require an explicit
model.

### Subagent pinning

A subagent task keeps the model it was given for `smartRouterPinTtlMs` (2 hours
of idle time). The pin key combines the routing session and agent attribution:
`x-claude-code-session-id` and `x-claude-code-agent-id` for Claude, and
`session-id` and `thread-id` for Codex. A request without attribution headers
pins to its logical user turn instead.

Pins are stored through AppKit `CacheManager` by default, so configured
Lakebase or PostgreSQL persistence is shared across replicas. Supply
`smartRouterStore`, an object with `get` and `set`, to use another backend. Only
the selected model and bounded route metadata are stored. Prompts and responses
are not.

### Retries and fail-open

A 429 or 503 from Smart Router is retried up to `smartRouterRetries` (2) times.
All attempts share one `smartRouterTimeoutMs` (10 seconds) deadline. A
`Retry-After` value is honored up to `smartRouterRetryAfterMaxMs` (60 seconds). A
retry that would leave less than `smartRouterMinAttemptMs` (5 seconds) before the
deadline is skipped.

When selection fails and `smartRouterFailOpen` is `true` (default), the request
uses the default model. With `false`, the request fails. A failed selection
invalidates the positive availability probe.

The availability probe controls whether `smart-router` is listed.
`routerProbeTtlMs` (5 minutes) caches a success, `routerProbeNegativeTtlMs` (30
seconds) caches a failure, and `routerProbeRefreshMs` (1 hour) sets the
background refresh interval. `smartRouter: "true"` fails discovery when the
router is unavailable.

Responses carry `x-dbx-tools-smart-router-model` (selected model),
`x-dbx-tools-smart-router-route-model` (model returned by the route),
`x-dbx-tools-smart-router-harness`, `x-dbx-tools-smart-router-source`,
`x-dbx-tools-smart-router-task-tier`, `x-dbx-tools-smart-router-served-tier`,
`x-dbx-tools-smart-router-profiler-status`, `x-dbx-tools-smart-router-explanation`,
and `x-dbx-tools-smart-router-canonical-model`. The upstream response body keeps
its own model identity.

To select a model without starting the server, pass a JSON or text file, or `-`
for standard input:

```sh
dbx model-gateway --profile PROFILE --select-model-from request.json
```

## Failover and rate limits

One failover executor handles concrete models, fallback chains, AI Decide, and
Smart Router. A strategy turns a request into an ordered list of candidates. The
executor then works through that list within two limits per request:
`retryMax` (3) retries, and `retryBudgetMs` (30 seconds) of total recovery time
measured from the first failure.

For each failure, the executor takes the first applicable step:

1. **Same-model wait.** A 429 with a retry hint no longer than
   `retrySameModelWaitMs` (15 seconds) waits on the same model. This happens up
   to `retrySameModelWaits` (2) times per request and keeps the prompt cache warm.
2. **Other profiles.** With `failoverProfiles` (default `true`), the executor
   tries later profiles that advertise the same model, in declaration order.
3. **Next candidate.** With `failoverModels` (default `true`), the executor moves
   to the next chain member or AI Decide alternative. A non-429 availability
   failure cools that model for `failureCooldownMs` (60 seconds). A credential or
   connection failure cools the profile for `profileFailureCooldownMs` (30
   seconds).
4. **AI Decide replan.** When the alternatives of a decision fail, AI Decide makes
   one fresh decision, within `aiDecideMaxDecisions`.
5. **Pool wait.** When every candidate is cooling, the executor waits once
   (`retryPoolWaits`, default 1) for the earliest cooldown to end. The wait counts
   against the budget.

When no candidate can serve the request, the gateway returns HTTP 429 with the
earliest known `Retry-After` interval. With `skipCooling` (default `true`),
cooling targets are skipped instead of waited on. Retryable failures that carry
no upstream hint use `retryBackoffMs` (1 second) with exponential growth, capped
at `retryBackoffMaxMs` (5 seconds).

Retries happen only before response headers are returned. A streamed response is
never replayed on another model.

An explicit model that the client names does not move to another candidate. It
returns the upstream failure, except for the same-model wait. A non-429 error does
not cool an explicit model.

### Cooldown rules

Cooldowns are keyed by workspace and model id, so two profiles that point at the
same workspace share one limit. A cooldown ends after the reported interval, and
the next request probes the target again. Finishing a wait does not prove that
the limit has cleared.

Cooldown duration resolves in this order:

1. `Retry-After` header, then the JSON `retry_after` value, when
   `rateLimitUpstreamHints` is `prefer` (default). `ignore` skips both.
2. `rateLimitWorkspaceTokenCooldownMs` (60 seconds) when the response reports a
   workspace tokens-per-minute limit without a hint.
3. `rateLimitCooldownMs` (15 seconds) for other 429 responses without a hint.

The result is clamped to `rateLimitMinCooldownMs` (0) and
`rateLimitMaxCooldownMs` (1 hour).

Embedded callers can tune cooldowns for a profile, a model, or one exact
model and profile pair with `rateLimitOverrides`. The resolved policy merges the
global options, then the profile, then the model, then the last matching target.
This option is not exposed as a CLI flag:

```ts
import { modelGateway } from "@dbx-tools/appkit-model-gateway";

modelGateway({
  profiles: [
    { profile: "<PRIMARY_PROFILE>", workspace: primaryWorkspace, client: primaryClient },
    { profile: "<FALLBACK_PROFILE>", workspace: fallbackWorkspace, client: fallbackClient },
  ],
  fallbackChain: ["code:gpt-6.1-sol,gpt-6-sol,gpt-5.6-sol"],
  rateLimitOverrides: {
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

Cooldown fields are `defaultMs`, `workspaceTokenMs`, `minimumMs`, `maximumMs`,
and `upstreamHints`. Use `default` as the profile key for an unnamed profile.

## Configuration

The CLI and the plugin share one set of flat options. Each option name is the
camel-case form of its flag: `--ai-decide-affinity` is `aiDecideAffinity`, and
`--fallback-chain` is `fallbackChain`. Each option's default, environment
variable, and accepted values are listed in the generated `dbx model-gateway`
reference in the [CLI package](../../cli/dbx-tools). This README does not
repeat that table.

Durations accept milliseconds or a shorthand such as `30s` or `2h`.

`model` and `modelTier` set the default selection for requests that name no
model. `preferSystemModels` selects `system.ai.*` services for non-exact
selection. Use `overrides` when workspace metadata must be corrected for a
specific model. For example, disable an advertised capability that the selected
gateway route cannot use:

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

## Request compatibility

Requests stay on a native streaming path when the selected model supports the
client protocol. When protocols differ, the gateway translates the request and
response through Vercel AI SDK messages. Embeddings use a direct Databricks
embeddings route and are not translated.

Translation keeps text, images, files, tools, tool choice, tool results and
errors, output limits, stop sequences, structured output, reasoning effort,
usage, finish reasons, streaming, and cancellation. Some features take another
form on the way:

- A custom tool, such as Codex `apply_patch`, reaches the model as a function
  with one text field. Its call returns as a custom tool call with the raw text.
- A tool that its provider defines and runs, such as Anthropic web search, is
  left out.
- A file URL goes to the model unchanged. The gateway never downloads it, so the
  call fails when the model's API does not accept that URL. An attachment that
  is neither inline data nor a web link, such as a provider file id, becomes a
  short note in the text.
- Reasoning returns as Responses reasoning items and Chat `reasoning_content`.
  Anthropic clients receive none, because a thinking block needs a signature only
  Anthropic can make.
- An upstream error keeps its status, headers and body. A response that fails or
  stops early ends as an error in the client's protocol, never as a completed
  response.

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

Reasoning effort is adapted to the selected concrete model on every attempt. An
explicit `xhigh` request becomes `high` when that is the nearest supported effort
at or below the request. Every attempt starts from the original request.

### Prompt caching and output limits

Each conversation's prompt prefix is cached on every endpoint that supports it.
The gateway takes one key per request: the client's `prompt_cache_key`, then a
thread id (`thread-id`, `x-mastra-thread-id`), then the session id. It applies
the matching signal to the final upstream body, after any translation:

| Endpoint                                                               | Signal added when the client sent none                           |
| ---------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Responses (serving, Codex AI Gateway, Unity Gateway Unified Responses) | `prompt_cache_key`                                               |
| Chat Completions, GPT models                                           | `prompt_cache_key`                                               |
| Anthropic Messages (serving or Unity Gateway)                          | request-level `cache_control`, unless the client set breakpoints |

GPT caches without a key; Claude on Unified Responses caches only with one, and
Anthropic Messages only with `cache_control`. Claude's Chat Completions and
Anthropic Messages endpoints reject `prompt_cache_key`, so it is never sent there.

A request that sets no output limit gets the model's documented catalog limit on
Unified Responses and translated routes. Unity Gateway otherwise stops Claude at
8,192 output tokens. A length-limited translated Responses stream ends with
`response.incomplete` and `incomplete_details.reason: "max_output_tokens"`, so the
client sees truncated output instead of a completed turn.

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

### Namespaced tools

Codex sends MCP tools as `namespace` tools and runs a returned call only when
it names both the namespace and the tool. GPT models on OpenAI-backed services
handle that themselves, and their requests pass through unchanged. For every
other model, on translated and direct routes, the gateway presents each
namespace member as its own function, with its description and schema, under
a name such as `mcp__model_upgrade__request_model_upgrade`. It maps returned
calls back to their namespace and name in streaming and non-streaming
responses. The same mapping applies to replayed calls, `tool_choice`,
`allowed_tools` and tools loaded through `tool_search_output`. Clashing,
duplicate and overlong names get a short stable suffix.

AI Decide and Smart Router models advertise Codex tool search, so Codex sends
MCP tools only after the model searches for them with its own `tool_search`
tool. For the same models, `tool_search` is offered as a function, a returned
call goes back to Codex as a `tool_search_call`, and the tools Codex loads
become callable functions on the next request.

Two schema changes keep those tools usable. Translated routes merge a root
`oneOf`, `anyOf` or `allOf` into one object schema, which Anthropic requires.
Gemini routes relax only the required fields and array minimums that close a
recursive reference loop, which Gemini rejects. Each tool still validates the
arguments it receives.

A GPT parent encrypts its subagents' tasks, which only OpenAI-backed models can
read. To run those subagents on Claude or another non-GPT model, turn off
`features.multi_agent_v2`; see the next section.

### Subagent tasks

Codex sends a subagent's task as an `agent_message` input item. When the
parent runs on a GPT model, the task text is encrypted by that model's
backend, and only a backend that holds the same key can read it. The gateway
cannot read it either, and never tries to. A request carrying one goes only
to a model and route that a probe showed can read it, in every workspace that
serves the model:

- A named model that cannot read it answers 400 with `encrypted_agent_message`
  in the message.
- AI Decide, Smart Router, a tier, the default model and fallback chains
  choose among models that can, including after a session was pinned to one
  that cannot. With none, the request answers 400.
- Plain `agent_message` text is passed on as user text, so translated routes
  and the routers see it.

A Claude or Gemini parent does not encrypt the task, but Codex still puts it in
the `encrypted_content` field. The gateway sends that readable text as
`input_text`, so the subagent can run on any model. A subagent that inherits
its parent's history also inherits tool calls with no output, which GPT models
reject. The gateway answers those with "No result was recorded for this tool
call."

Support differs by workspace, so it is probed locally. Capture a Codex rollout
whose subagent task has a known answer, then run:

```sh
bun packages/js/node/appkit-model-gateway/scripts/probe-encrypted-agent-messages.ts \
  --rollout ~/.codex/sessions/<date>/rollout-<id>.jsonl --expect 187863 \
  --producer gpt-6.3-astra --profile <profile> [--profile <profile> ...]
```

The probe writes `~/.dbx-tools/model-gateway/encrypted-agent-messages.json`,
which the gateway rereads on its next catalogue load. Until a model passes,
it is treated as unable to read encrypted tasks. Set the
`encryptedAgentMessageProbeFile` gateway option to use another file, or to
`false` to turn this off.

## Discover models

```ts
import { createModelGatewayClient } from "@dbx-tools/shared-model-gateway";

const client = createModelGatewayClient({ baseUrl: "http://127.0.0.1:4000/" });
const models = await client.listModels({ search: "sonnet" });
```

Use `{ codex: true }` when a Codex client needs its native catalogue shape.

## Subscribe to operational events

Add `--events` to expose the authenticated `GET /v1/events` SSE route and enable
the typed in-process `gateway.subscribe()` hook. Events are disabled by default.
Subscribers receive an instance-local counter snapshot followed by named events.
The lifecycle covers every inference route: concrete Chat, Responses, Anthropic
Messages, and embeddings requests; Smart Router and AI Decide selection; and
fallback chains.

The wire contract is `MODEL_EVENT_VERSION` 7. Schemas are strict, so a reader
built for version 6 rejects version 7 events. Parse events with the browser-safe
schema from the shared model package:

```ts
import { ModelEventSchema, type ModelEvent } from "@dbx-tools/shared-model";

const event: ModelEvent = ModelEventSchema.parse(JSON.parse(data));
```

Event types:

| Group          | Types                                                                                          | Notes                                                                                                                                                     |
| -------------- | ---------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Request        | `request.started`, `request.completed`, `request.usage`, `request.terminal`                    | `request.completed` means routing and dispatch finished and headers or a classified failure are known. `request.terminal` is emitted by the HTTP adapter. |
| Output         | `request.first-output`, `request.first-text`, `generation.finished`                            | First meaningful output, first visible text, and the normalized finish reason. Each first-output event is emitted at most once per response.              |
| Routing        | `router.started`, `router.completed`, `route.selected`, `route.moved`                          | `route.moved` replaces `chain.moved`. Its `reason` is `rate-limit`, `unavailable`, `incompatible`, or `timeout`.                                          |
| Attempts       | `attempt.started`, `attempt.completed`                                                         | One pair per upstream dispatch. Compatibility retries and fallback retries keep one logical request and distinct attempt numbers.                         |
| Rate limits    | `rate-limit.activated`, `rate-limit.recovered`, `cooldown.wait.started`, `cooldown.wait.ended` | `recovered` is emitted only after a later non-429 probe succeeds. Expiry of a cooldown emits nothing. Wait events appear only when the gateway waits.     |
| Stream control | `snapshot`, `gap`                                                                              | A full subscriber queue is replaced by one `gap` event, and that subscriber is then removed.                                                              |

### Match events to a chat

Every event that carries a `requestId` also carries `session` when the client
supplied a session id. A prompt-hash session has no `session`, and `snapshot` and
`gap` never do.

- `session.idSha256` is the lowercase hex SHA-256 of the UTF-8 session id after
  trimming. Compute the same value from the id you already know with
  `sessionIdSha256(id)` from `@dbx-tools/shared-model` (it needs Web Crypto).
- `session.client` names where the id came from: `dbx-tools`
  (`x-dbx-tools-session-id`), `claude-code` (`x-claude-code-session-id`),
  `codex` (`session_id`, `session-id`, or `x-codex-turn-metadata`), `mastra`
  (`x-mastra-thread-id`), or `body` (`prompt_cache_key` or `metadata.user_id`).
- `session.agentIdSha256` hashes the subagent id (`x-claude-code-agent-id` or
  `thread-id`) the same way, when present.

Raw session ids, prompts, and profile names are never published. The stream is
authenticated, but consumers persist and log payloads, so the hash is defense in
depth.

```ts
import { ModelEventSchema, sessionIdSha256 } from "@dbx-tools/shared-model";

const mine = await sessionIdSha256(codexSessionId);
const event = ModelEventSchema.parse(JSON.parse(data));
if ("session" in event && event.session?.idSha256 === mine) show(event);
```

Changes describe themselves, so a consumer needs no state of its own:

- `route.selected` is emitted for every routed request, including affinity
  reuse. It carries `reasoningEffort` and, when the session's last selection for
  the same strategy and tier had a different model or effort, `previous`
  (`model`, `reasoningEffort`). A replan, upgrade, fail-open fallback, or new
  decision replacing an affinity therefore names what it replaced. The gateway
  remembers the last selection in memory for `aiDecideSessionTtlMs`.
- `attempt.started` carries the candidate's `reasoningEffort` and, when the model
  or profile differs from the request's previous attempt, `previous` (`model`,
  `profileIndex`). A rate-limit failover or profile switch is explicit.
- `route.moved` names `fromModel`, `toModel`, and `reason`.

Unchanged events are not suppressed. Deduplicate by `decisionId` or `requestId`.

### Requested and attempted models

Request events separate the requested identity from the attempted one. A request
for `gpt-sol` can produce an attempt with `requestedModel: "gpt-sol"` and
`actualModel: "databricks-gpt-6-1-sol"`. Virtual routes keep their virtual id as
`requestedModel`. Each attempt reports its concrete `actualModel`. Requests
selected only by tier or by automatic selection omit `requestedModel` and report
`selectionSource`, plus `requestedModelTier` when applicable.

The allowlisted event schema excludes prompts, responses, tool content,
credentials, headers, profile names, workspace URLs, upstream request ids, and
unrestricted error bodies. Custom endpoint names use process-local opaque labels.

Publication is best effort and memory only. Events are not written to disk and
are not replayed after a restart. A subscriber failure cannot change an
inference outcome. The gateway does not filter, store, or aggregate events for
consumers. Subscribers own those tasks.

When events are disabled, the gateway allocates no event envelopes or dispatch
work. When enabled without subscribers, it keeps only bounded counters for the
next snapshot. With subscribers, each one has a 32-event queue and at most one
callback in flight. Callbacks run after the publisher returns, and the gateway
never awaits them. A synchronous callback can still block the event loop when its
turn runs, so callbacks should enqueue work and return.

`request.completed` does not mean that a streaming body reached its final chunk.
The gateway does not tee or drain response bodies for telemetry. `request.usage`
follows body consumption or cancellation. Omitted token counts are unknown, not
zero. Direct requests report `source: "upstream"`, and translated requests report
`source: "ai-sdk"`. Only the returned model's usage is reported for fallback
chains.

Operational warnings for rate limits and upstream errors remain in the
operational logs.

## Response headers

Every gateway response carries these headers when the route applies:

| Header                              | Meaning                                                                                                                                                          |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `x-dbx-tools-upstream`              | Upstream protocol used for the response, such as `ai-sdk` when translation was needed.                                                                           |
| `x-dbx-tools-route-strategy`        | `explicit`, `chain`, `ai-decide`, or `smart-router`.                                                                                                             |
| `x-dbx-tools-selected-model`        | Concrete model that produced the response. Set for routed (not explicit) requests.                                                                               |
| `x-dbx-tools-route-candidate`       | Zero-based position of the returned candidate in the route plan. Set for routed requests.                                                                        |
| `x-dbx-tools-fallback-chain`        | Name of the fallback chain that served the request.                                                                                                              |
| `x-dbx-tools-request-normalization` | Chat responses only: normalization applied to the request. Duplicate counts use `x-dbx-tools-request-duplicate-items` and `x-dbx-tools-request-duplicate-tools`. |

AI Decide and Smart Router headers are listed in their sections above.

## Package API

- `modelGateway()` registers the AppKit plugin.
- `gateway` handles protocol-neutral gateway requests.
- `registry` discovers and resolves workspace models.
- `router` selects a compatible route from model capabilities.
- `smartRouter` builds task context, probes availability, and calls the Smart Router route API.
- `transport` sends requests to Databricks model APIs.
