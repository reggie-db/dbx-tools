# Connect model clients to Databricks

Use the model gateway when an OpenAI, Anthropic, embedding, or Codex client
must call models available in a Databricks workspace. The gateway discovers
compatible models, preserves each client's protocol when possible, and
translates requests when the selected Databricks route uses another supported
protocol.

## Choose where the gateway runs

Run the CLI in the foreground for a temporary endpoint, or install it as a
current-user service for a stable local endpoint. Applications that already
use AI SDK models can use [the in-process runtime](../packages/js/node/model-runtime/README.md)
without a listener.

## Run a local endpoint

The foreground CLI exposes OpenAI Responses and Chat Completions, Anthropic
Messages, OpenAI-compatible embeddings, and Codex model discovery and Responses
traffic. The generated CLI package guide owns its runnable command, listener,
authentication, and profile options.

Clients can send an exact Databricks endpoint or model service name. A chat
request can also omit `model` and let the gateway select a compatible default,
or send `x-dbx-tools-model-tier` to restrict selection to a catalog-owned
objective tier. AI Decide virtual model ids such as `ai-decide-auto` route to
a concrete chat model. Embedding requests require an explicit model.

Repeated profiles form an ordered fallback list. Discovery merges their model
catalogues and inference only attempts profiles that serve the selected model.

Use an explicit profile when a command must target a specific workspace. The
CLI can otherwise resolve a configured project profile for ordinary local
use.

## Keep the local endpoint running

Install the gateway as a current-user service when editors, agents, or other
local clients need a stable endpoint. The service uses the CLI's resolved
configuration and starts independently of the terminal. Reinstall it after
upgrading the CLI so the installed executable and saved service configuration
match the new version.

## Understand compatibility limits

The gateway keeps requests on a native streaming path when the selected model
supports the client protocol. Cross-protocol requests preserve text, function
tools, reasoning, usage, finish reasons, streaming, and cancellation through
the shared protocol translator. Embeddings use a direct Databricks route.

Stateful Responses options that cannot be preserved across routes are rejected.
Model-specific capabilities, including web search and custom tools, are exposed
only when discovery reports that the selected model supports them.

The [CLI package guide](../packages/js/cli/dbx-tools/README.md#serve-models-to-local-tools)
contains additional foreground and service workflows. The
[@dbx-tools/model-gateway guide](../packages/js/node/model-gateway/README.md)
documents proxy startup and the in-process alternative. The generated command reference remains the source of truth for
listener, authentication, fallback, and routing options.
