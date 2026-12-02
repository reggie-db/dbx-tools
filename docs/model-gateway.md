# Connect model clients to Databricks

Use the model gateway when an OpenAI, Anthropic, embedding, or Codex client
must call models available in a Databricks workspace.

## Start the gateway

```sh
dbx model-gateway --profile <profile>
```

Point a compatible client at `http://127.0.0.1:4000/v1`.

The [CLI package guide](../packages/js/cli/dbx-tools/README.md#serve-models-to-local-tools)
owns foreground and service workflows. The generated command reference owns
listener, authentication, fallback, and routing options.

## Embed the gateway

Register
[@dbx-tools/appkit-model-gateway](../packages/js/node/appkit-model-gateway/README.md)
when model routes belong inside a Databricks App. Use the standalone CLI when
local tools need a shared current-user endpoint.
