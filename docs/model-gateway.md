# Connect model clients to Databricks

Use the model gateway when an OpenAI, Anthropic, embedding, or Codex client must
call models available in a Databricks workspace.

## Choose a gateway mode

Use the foreground CLI for one local session:

```bash
dbx model-gateway \
  --profile <primary-profile> \
  --profile <fallback-profile>
```

Repeat `--profile` to define an ordered fallback list. Discovery, model
selection, Smart Router, and AI Decide use the first profile. If inference
returns HTTP 429, the gateway retries the same model through the next profile
whose workspace is not cooling down. Cooldowns are scoped to workspace and
model id, not profile name, and the gateway returns to the first profile after
the retry interval expires.

The default listener is `tcp://0.0.0.0:4000`. Requests arriving directly from
the local loopback interface may omit authentication. Other requests receive
HTTP 401 unless a bearer token is configured. The gateway uses the direct
socket peer and ignores forwarded-address headers for this decision.

Use a token file for an installed service or a remotely reachable gateway:

```bash
dbx model-gateway \
  --profile <profile> \
  --bearer-token-file ~/.config/dbx-tools/model-gateway.token
```

If the file, its parent path, or its token value is missing, the gateway creates
a random token through a cross-process check-lock-check sequence. It logs that
the file was created or updated without logging the token, and restricts the
file to mode `0600`.

Disable unauthenticated loopback access when every request must provide the
token:

```bash
dbx model-gateway \
  --no-allow-loopback \
  --bearer-token-file ~/.config/dbx-tools/model-gateway.token
```

The command fails before startup when loopback access is disabled without a
token or token file. Print the effective token, creating the configured token
file when needed, with:

```bash
dbx model-gateway \
  --bearer-token-file ~/.config/dbx-tools/model-gateway.token \
  token
```

The gateway uses `Retry-After` before a JSON `retry_after` field. A Databricks
workspace tokens-per-minute response without explicit timing cools down for 60
seconds; other 429 responses without timing cool down for 15 seconds.

Select `auto` when the gateway should choose both the concrete model and
reasoning budget for the current user turn:

```bash
curl http://127.0.0.1:4000/v1/responses \
  -H 'content-type: application/json' \
  -d '{
    "model": "auto",
    "input": "Refactor the authorization layer across the repository"
  }'
```

`auto` also works with Chat Completions and Anthropic Messages. It is not valid
for embeddings. Concrete model ids, model-class headers, and explicit reasoning
fields remain authoritative.

Install the current-user service when local tools need the endpoint after the
terminal closes:

```bash
dbx model-gateway \
  --profile <primary-profile> \
  --profile <fallback-profile> \
  service install
dbx model-gateway service status
```

Register the AppKit plugin when model routes belong to a Databricks App:

```ts
import { server } from "@databricks/appkit";
import { appkit } from "@dbx-tools/appkit";
import { modelGateway } from "@dbx-tools/appkit-model-gateway";

await appkit.createApp({
  plugins: [server(), modelGateway()],
});
```

The standalone base URL is [http://127.0.0.1:4000/v1](http://127.0.0.1:4000/v1).
The default embedded
base path is `/api/model-gateway/v1`.

## Call an OpenAI-compatible route

List models:

```bash
curl http://127.0.0.1:4000/v1/models
```

Send a Responses request:

```bash
curl http://127.0.0.1:4000/v1/responses \
  -H 'content-type: application/json' \
  -H 'x-dbx-tools-model-class: chat-balanced' \
  -d '{
    "input": "Explain this repository in three sentences."
  }'
```

The gateway resolves loose model names and capability classes against the live
workspace catalogue. An exact serving endpoint or `system.ai.*` service name
wins over automatic selection.

## Understand request parameter translation

The gateway translates parameters only when it has provider-safe metadata or a
specific Databricks error response. Unknown custom endpoints keep valid numeric
sampling values unchanged.

### Temperature translation

The following flow shows how the gateway handles `temperature`.

```mermaid
flowchart TD
    accTitle: Temperature translation
    accDescr: The gateway preserves omitted and unknown numeric temperatures, removes null and unsupported temperatures, rejects invalid values, and clamps supported Databricks values.
    start["temperature"] --> present{{"Present?"}}
    present -->|No| unchanged["Unchanged"]
    present -->|Yes| null{{"Null?"}}
    null -->|Yes| remove["Remove"]
    null -->|No| finite{{"Finite number?"}}
    finite -->|No| invalid["HTTP 400"]
    finite -->|Yes| metadata{{"models.dev metadata?"}}
    metadata -->|No| preserve["Keep value"]
    metadata -->|Yes| supported{{"Supported?"}}
    supported -->|No| remove
    supported -->|Yes| clamp["Clamp to 0-2"]
```

Temperature support comes from the Databricks provider records in the committed
models.dev snapshot. The daily metadata refresh keeps the previous cached or
committed snapshot when models.dev is unavailable.

### Reasoning translation

The following flow shows how the gateway maps reasoning effort and retries a
Databricks request.

```mermaid
flowchart TD
    accTitle: Reasoning effort translation
    accDescr: The gateway normalizes reasoning effort, selects the first available supported ladder, scales down to a supported level, and retries once after a reasoning-specific Databricks error.
    start["Read effort"] --> normalize["Normalize level or alias"]
    normalize --> valid{{"Valid?"}}
    valid -->|No, null, none| centered["Center on medium"]
    valid -->|Yes| ladder["First available ladder"]
    ladder --> docs["1. Databricks docs"]
    ladder --> params["2. modelparams.dev"]
    ladder --> learned["3. Learned errors"]
    ladder --> family["4. Family fallback"]
    docs --> scale["Scale to nearest level"]
    params --> scale
    learned --> scale
    family --> scale
    centered --> scale
    scale --> send["Send request"]
    send --> rejected{{"Rejected?"}}
    rejected -->|No| response["Return response"]
    rejected -->|Lists values| learn["Learn values, retry once"]
    rejected -->|Unsupported| strip["Strip reasoning, retry once"]
```

The reasoning ladder uses Databricks documentation first, then modelparams.dev
effort enums, learned Databricks error values, and family defaults. A
provider-specific boolean such as Qwen `enable_thinking` does not define a
generic effort ladder. If Databricks reports that the model does not support the
reasoning field, the gateway removes the field and retries once.

## Use Anthropic, embeddings, or Codex

The gateway also serves:

- Anthropic Messages.
- OpenAI-compatible embeddings.
- Codex model discovery and Responses traffic.
- OpenAI Chat Completions.

Configure Codex with `wire_api = "responses"` and
`supports_websockets = false`. Codex requests advertise their client identity
and receive a compatible model catalogue.

## Choose model policy

Use `model` for an exact or fuzzy name. Use `modelClass` for a capability band
such as `chat-fast` or `chat-thinking`.

Set `preferSystemModels` or pass `--prefer-system-models` to prefer eligible
`system.ai.*` services for non-exact Responses requests. Exact names remain
authoritative.

Use model overrides only to correct workspace metadata for a known model. For
example, disable web search when the selected gateway route cannot use an
advertised capability.

## Use Smart Router

Request the virtual model `smart-router` to let Databricks `task_v3` select one
compatible `system.ai.*` model. The gateway sends the candidate model-service
names, coding-agent harness, and bounded task context to
`POST /ai-gateway/routing/v1/routes:select`, validates that the returned model
was offered, then forwards the original request unchanged to that concrete
model. OpenAI Responses and Chat Completions use the `codex` harness; Anthropic
Messages uses `claude`.

Unity Gateway itself routes before launching the concrete Claude or Codex
model, so it has no virtual `auto` model. This gateway's `smart-router` adapter
uses Unity Gateway's public skill and command spelling (`smart-router`) while
providing equivalent selection through ordinary model APIs.

The context service accepts a Responses request, a Chat or Anthropic message
array, JSON text, plain text, or a generic object. It extracts task-like fields
and recent user/assistant text while excluding credentials, headers, tool
schemas, tool arguments, image bytes, and other secret-bearing fields. Typical
inputs include:

- A coding request with tools or patch application: offer tool-capable coding
  models and let Smart Router choose the appropriate task tier.
- A long repository refactor or multi-file debugging request: preserve bounded
  recent context and offer reasoning-capable coding models.
- A short explanation, rewrite, or lookup: Smart Router can choose a faster
  compatible model without a local task classifier.
- An Anthropic Messages request: use the Claude harness and only offer models
  that support the Anthropic protocol and requested features.
- A Responses request with image input, web search, structured output, or an
  explicit reasoning effort: filter the candidate menu to models that support
  every requested capability before routing.

`smartRouter` accepts `auto`, `true`, or `false`. `auto` is the default and
advertises the virtual model only when the capability probe succeeds. `true`
makes `/v1/models` return an error when Smart Router is unavailable. `false`
disables the virtual model.

The first model-list lookup waits for an identity-scoped AppKit cache lookup or
a live probe. Later stale in-process values return immediately while one refresh
runs in the background through `@dbx-tools/cache` `refreshAfterWrite`. Unused
entries do not run timers. Probe results use AppKit's configured persistent
cache when available and are invalidated immediately when a real Smart Router
selection fails. Explicit inference skips the synthetic probe because the real
selection is already the availability check. Logical-turn model selections
remain pinned through tool calls and retries with AppKit's shared cache.

Inspect these response headers for the selected route:

- `x-dbx-tools-smart-router-model`
- `x-dbx-tools-smart-router-route-model`
- `x-dbx-tools-smart-router-harness`
- `x-dbx-tools-smart-router-source`
- `x-dbx-tools-smart-router-task-tier`
- `x-dbx-tools-smart-router-served-tier`
- `x-dbx-tools-smart-router-profiler-status`

Select a model for a request file without starting the gateway:

```sh
dbx model-gateway --profile PROFILE --select-model-from request.json
```

## Understand protocol limits

The gateway uses direct streaming when the selected model supports the client
protocol. It uses Vercel AI SDK translation when protocols differ.

The Responses API rejects stateful options that cannot be preserved, including
`previous_response_id`, `store: true`, and `background: true`.

Web search and custom tools require a model that advertises the corresponding
capability.

## <a id="additional-resources"></a> Additional resources

- [@dbx-tools/appkit-model-gateway](../packages/js/node/appkit-model-gateway/README.md)
- [@dbx-tools/shared-model-gateway](../packages/js/shared/model-gateway/README.md)
- [@dbx-tools/model](../packages/js/node/model/README.md)
- [@dbx-tools/cli](../packages/js/cli/dbx-tools/README.md)
