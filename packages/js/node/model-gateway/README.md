# @dbx-tools/model-gateway

Serve Databricks models through a standalone HTTP proxy for OpenAI- and Anthropic-compatible clients. The gateway uses `@dbx-tools/model-runtime` for model discovery, routing, and failover.

## Start the proxy

```sh
dbx model-gateway --profile MY-PROFILE
```

The proxy uses the configured Databricks profile for outbound model calls. Clients authenticate to the proxy with its gateway bearer token; retrieve it with `dbx model-gateway token`. Keep the listener bound to loopback unless remote clients need access.

## Use the runtime without an HTTP listener

For in-process calls from applications such as Mastra, use [`@dbx-tools/model-runtime`](../model-runtime) instead. The runtime does not start a proxy or require AppKit.
