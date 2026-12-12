# @dbx-tools/opencode-ai-decide

Native OpenCode plugin that adds Auto, Prophet, Elite, Jackal, and Grunt over
the Databricks models already registered in OpenCode.

## Configure AI Decide

```json
{
  "plugins": ["@dbx-tools/opencode-model-provider", "@dbx-tools/opencode-ai-decide"]
}
```

The provider plugin must appear first. AI Decide reads OpenCode's active model
registry, watches Databricks HTTP responses, and supplies recent calls, failures,
HTTP statuses, and failure age to each adaptive decision. It resolves a selector
to the chosen native provider/model reference before inference.

This package does not import the AppKit model gateway. It uses the shared
Databricks AI Decide transport and bounded decision primitive from
`@dbx-tools/model`.

## Run a selector

Selectors remain under the base Databricks provider even when real models have
profile-scoped IDs.

```sh
opencode run --model databricks/auto "Implement the current task."
```
