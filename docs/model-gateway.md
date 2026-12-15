# Connect model clients to Databricks

Use the model gateway when an OpenAI, Anthropic, embedding, or Codex client
must call models available in a Databricks workspace. The gateway discovers
compatible models, preserves each client's protocol when possible, and
translates requests when the selected Databricks route uses another supported
protocol.

## Choose where the gateway runs

Use one of three deployment modes:

- Run the CLI in the foreground for a local tool or a temporary development
  session.
- Install the current-user service when local clients need the endpoint after
  the terminal closes.
- Register the AppKit plugin when the model routes belong to a Databricks App
  and must use its identity and deployment lifecycle.

These modes share the gateway's model discovery, selection, protocol
translation, and routing. The deployment mode determines who owns the process,
identity, and endpoint.

## Run a local endpoint

The foreground CLI exposes OpenAI Responses and Chat Completions, Anthropic
Messages, OpenAI-compatible embeddings, and Codex model discovery and Responses
traffic. The generated CLI package guide owns its runnable command, listener,
authentication, and profile options.

Clients can send an exact Databricks endpoint or model service name. A chat
request can also omit `model` and let the gateway select a compatible default,
or send `x-dbx-tools-model-group` to restrict selection to a catalog-owned
objective group. The virtual
`smart-router` model delegates supported chat selection to Databricks Smart
Router when that capability is available. Embedding requests require an
explicit model.

Repeated profiles form an ordered rate-limit fallback list. Discovery uses the
first profile. If inference receives HTTP 429, the gateway retries the same
upstream model through the next available workspace and returns to the first
profile after its cooldown expires. Profiles for the same workspace share the
same workspace-and-model cooldown.

Use an explicit profile when a command must target a specific workspace. The
CLI can otherwise resolve a configured project profile for ordinary local
use.

## Keep the local endpoint running

Install the gateway as a current-user service when editors, agents, or other
local clients need a stable endpoint. The service uses the CLI's resolved
configuration and starts independently of the terminal. Reinstall it after
upgrading the CLI so the installed executable and saved service configuration
match the new version.

## Embed the gateway in AppKit

Register the plugin when model access is part of an application rather than a
developer-machine endpoint:

```ts
import { createApp, server } from "@databricks/appkit";
import { modelGateway } from "@dbx-tools/appkit-model-gateway";

await createApp({
  plugins: [modelGateway(), server()],
});
```

AppKit publishes the compatible route set through the plugin client
configuration. Browser clients should consume that configuration rather than
copying the plugin base path.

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
[@dbx-tools/appkit-model-gateway guide](../packages/js/node/appkit-model-gateway/README.md)
documents Smart Router, model policy, Codex integration, and request
compatibility. The generated command reference remains the source of truth for
listener, authentication, fallback, and routing options.
