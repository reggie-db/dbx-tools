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
direct transport validation. Eligibility comes from live catalog capabilities:
active chat models must support tools, text input and output, and expose a
`system.ai` service identity. Context and output limits come from the catalog,
with missing limits filled from an exact native OpenCode model match. Models
without either source of limits remain unavailable for discovery.

Unified Responses supports translation across model families; the catalog's
native `responses` and `apply_patch` flags are not eligibility requirements.
Claude, Grok, Gemini, and open-source families can participate without those
native features. The plugin does not keep a publisher or model allowlist. It
does not register AI Decide selectors or import the AppKit model gateway.

Native catalog models retain their public IDs, request settings, and modes.
The plugin derives service aliases from the catalog's upstream `modelID`,
not the public picker ID. A Fast entry can name a direct fast service or use
the catalog's base-service priority setting; the plugin does not infer either
from its name. No per-model alias list is needed; explicit OpenCode model
overrides still take precedence.

Before a Unified Responses request leaves the process, the plugin validates the
resolved service alias and normalizes tool schemas that use top-level `oneOf`,
`allOf`, or `anyOf` into equivalent object-root shapes Claude accepts. When a
schema cannot be normalized, the request stays unchanged so AI Decide can still
see the upstream model-specific `400` and fail over if its retry policy allows
another candidate.

## Select a profile-scoped model

With the example configuration, select one profile explicitly.

```sh
opencode run --model databricks/primary/databricks-gpt-6-luna "Review this repository."
```
