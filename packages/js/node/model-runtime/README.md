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
  const { route } = await runtime.resolveNativeModel({ messages });
  const { model } = route.current;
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

## Fall back between models

`resolveNativeModel` returns `route`, the ordered models for one run. Use it when
the application builds its own prompts, because a prompt depends on the provider:

1. Call `await route.prepare()` before each prompt. It keeps the current model
   unless that model is cooling down and another is available.
2. Build the prompt for `route.current.model` and call it.
3. If the call fails, call `await route.advance()`. When it returns `true`, repeat
   from step 1. It returns `false` when the call already returned a stream, another
   model cannot fix the failure, or no model is left.

Retries and waits happen inside each call, so set the caller's own `maxRetries` to 0.
Cooldowns belong to the `ModelGateway` instance. Reuse one instance per caller so
that later runs skip a model that is rate limited.

Use [@dbx-tools/model-transport](../model-transport) when the model is already
selected and only the provider is needed. Use
[@dbx-tools/model-gateway](../model-gateway) for clients that need an HTTP endpoint.
