# @dbx-tools/model-runtime

Route Databricks model calls in process from Mastra or another AI SDK application.
The runtime resolves a concrete provider before prompt preparation. It does not
start a listener, require AppKit, or translate through an external HTTP API.
Databricks discovery and inference still require outbound network access.

## Resolve and call a model

```ts
import { createAuthClient } from "@dbx-tools/auth";
import { ModelGateway } from "@dbx-tools/model-runtime";
import { generateText } from "ai";

const client = await createAuthClient({ profile: "MY-PROFILE" });
const runtime = new ModelGateway({
  profiles: [{ client, workspace: client.host, identity: client.principal }],
});
try {
  const messages = [{ role: "user", content: "Explain Delta Lake." }] as const;
  const { model } = await runtime.resolveNativeModel({ messages });
  const { text } = await generateText({ model, messages: [...messages], maxRetries: 0 });
  console.log(text);
} finally {
  await runtime.close();
}
```

## Set identity and routing

Applications supply a trusted identity that remains stable across credential
renewal. Keep on-behalf-of credentials scoped to their caller. Supply a concrete
model id to bypass AI Decide or an `ai-decide-*` virtual id to request routing.
Once the runtime returns a provider stream, it does not retry or replay it.

Use [@dbx-tools/model-transport](../model-transport) when the model is already
selected and only the provider is needed. Use
[@dbx-tools/model-gateway](../model-gateway) for clients that need an HTTP endpoint.
