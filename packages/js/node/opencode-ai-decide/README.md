# @dbx-tools/opencode-ai-decide

Native OpenCode plugin that adds AI Decide - Auto, AI Decide - Prophet,
AI Decide - Elite, AI Decide - Jackal, and AI Decide - Grunt over the
Databricks models already registered in OpenCode.

## Configure AI Decide

```json
{
  "plugins": ["@dbx-tools/opencode-model-provider", "@dbx-tools/opencode-ai-decide"]
}
```

The provider plugin must appear first. AI Decide reads OpenCode's active model
registry, watches Databricks HTTP responses, and supplies recent calls, failures,
HTTP statuses, and failure age to each adaptive decision. It resolves a selector
to the chosen native provider/model reference before inference. Routing defaults
to one decision per user turn. Each new decision publishes a native durable
OpenCode session metadata event under `dbx-tools.ai-decide.selection`. Its
structured payload includes readable text, the requested selector, the concrete
model, the user-turn ID, and the routing observation without affecting
inference.

This package does not import the AppKit model gateway. It uses the shared
Databricks AI Decide transport and bounded decision primitive from
`@dbx-tools/model`.

## Run a selector

Selectors remain under the base Databricks provider even when real models have
profile-scoped IDs.

```sh
opencode run --model databricks/auto "Implement the current task."
```
