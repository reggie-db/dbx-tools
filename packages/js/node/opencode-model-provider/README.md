# @dbx-tools/opencode-model-provider

Native OpenCode server plugin that discovers compatible Databricks workspace
models and invokes them directly through Unified Responses.

## Configure the provider plugin

```json
{
  "plugins": [
    {
      "package": "@dbx-tools/opencode-model-provider",
      "options": { "profiles": ["PRIMARY", "SECONDARY"] }
    }
  ]
}
```

One profile uses `databricks/<model>`. Multiple profiles use profile-scoped
model IDs such as `databricks/primary/<model>` and
`databricks/secondary/<model>`. Profile names normalize to lowercase dash case;
ambiguous normalized names fail during setup.

The plugin owns model discovery, catalog-family ordering, authentication, and
direct transport validation. It does not register AI Decide selectors or import
the AppKit model gateway.

## Select a profile-scoped model

With the example configuration, select one profile explicitly.

```sh
opencode run --model databricks/primary/databricks-gpt-6-luna "Review this repository."
```
