# @dbx-tools/model-transport

Construct Vercel AI SDK ProviderV4 models for Databricks endpoints and translate
gateway traffic between supported model protocols.

## Invoke a Databricks model

Construct the AI SDK model after resolving the endpoint protocol and fresh
authentication headers for the current request:

```ts
import { createDatabricksLanguageModel } from "@dbx-tools/model-transport";
import { generateText } from "ai";

const model = createDatabricksLanguageModel({
  host: process.env.DATABRICKS_HOST!,
  modelId: "databricks-gpt-5-6-sol",
  protocol: "responses",
  headers: { authorization: `Bearer ${process.env.DATABRICKS_TOKEN}` },
});

const result = await generateText({ model, prompt: "Summarize the incident." });
console.log(result.text);
```

Use this package when a Node service needs to:

- construct a request-scoped AI SDK model for Databricks Chat Completions,
  Responses, or Anthropic Messages.
- translate OpenAI or Anthropic gateway messages to and from AI SDK messages.
- normalize Databricks Chat Completions request and response wire shapes.

Model discovery and capability policy remain in `@dbx-tools/model`.
Browser-safe model and gateway contracts remain in
[@dbx-tools/shared-model](../../shared/model) and
[@dbx-tools/shared-model-gateway](../../shared/model-gateway).

Use `chat`, `responses`, or `anthropic` according to the model-owned protocol
selection. The chat provider applies Databricks serving-wire repairs through a
provider-local `fetch`. It does not patch `globalThis.fetch`.

## Translate a gateway request

Decode an OpenAI or Anthropic request into AI SDK messages, call the model
through the AI SDK, and encode its output in the caller's protocol. With the
`model` from the previous example:

```ts
import {
  decodeGatewayRequest,
  encodeGatewayStream,
  generationEvents,
  startGeneration,
} from "@dbx-tools/model-transport";
import { streamText } from "ai";

const protocol = "openai-chat" as const;
const decoded = decodeGatewayRequest(protocol, {
  messages: [{ role: "user", content: "Hello" }],
});
const result = streamText({
  model,
  messages: [...decoded.messages],
  allowSystemInMessages: true,
  tools: decoded.tools,
  toolChoice: decoded.toolChoice,
  maxOutputTokens: decoded.maxOutputTokens,
  stopSequences: decoded.stopSequences,
});

const events = await startGeneration(generationEvents(result.stream));
const body = encodeGatewayStream(protocol, "databricks-gpt-5-6-sol", events, decoded);
```

`generationEvents` turns the AI SDK stream into ordered blocks of text,
reasoning and tool calls that end in one finish or one failure.
`startGeneration` throws when the call fails before any output, so the caller
can still answer with an error status; `gatewayFailure` reads that status and
message. For a JSON response, pass the events to `collectGeneration` and the
result to `encodeGatewayResponse`.

## Protocol coverage and limits

The provider side supports Databricks Chat Completions, Responses, and
Anthropic Messages. The gateway decoder and encoders support OpenAI Chat
Completions, OpenAI Responses, and Anthropic Messages for buffered and
streaming text and function-tool traffic. The model gateway sends embeddings
directly and doesn't translate them through this package.

Translation keeps:

- text, images and files, in messages and in tool results.
- function tools, custom tools, `tool_choice`, `allowed_tools` and
  `parallel_tool_calls: false`. A custom tool's call returns as a custom tool
  call with its raw text.
- tool results and tool errors.
- output limits, stop sequences, temperature, `top_p`, reasoning effort and
  structured output.
- reasoning, token usage and finish reasons. Anthropic clients don't receive
  reasoning, because a thinking block needs a signature only Anthropic can make.

`decodeGatewayMessages` decodes a request's conversation once and
caches it against the conversation array, so a router's decode and the chosen
model's translation share it; a body that replaces the conversation decodes
fresh. Translation doesn't implement stateful
Responses features such as `previous_response_id`, `store: true`, or
`background: true`, and it leaves out tools that a provider defines and runs
itself, such as Anthropic web search.

Pass `limits` to `createDatabricksLanguageModel` to apply documented model
limits from the catalog. With `forcedToolChoice: false`, a call whose
`toolChoice` is `required` or a named tool throws before it is sent; `auto` and
`none` pass through. With `adaptiveThinkingOnly: true`, Anthropic
`thinking: { type: "enabled" }` becomes `adaptive`.

Newer Claude models reject a replayed thinking block when the tools or earlier
messages have changed since it was created. The Anthropic provider asks the model
to drop such a block, so an agent can load tools between steps.

The Chat provider's request-scoped fetch removes unsupported fields, strips
provider reasoning blocks that can't be replayed, repairs assistant prefill
after tool results, and flattens array-valued response content while preserving
returned thinking as AI SDK reasoning events. It doesn't modify
`globalThis.fetch`.
