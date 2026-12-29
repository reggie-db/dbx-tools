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
ambiguous normalized names fail during setup. Discovery reads up to two profiles
concurrently, preserves their configured order, and never invokes embedding
endpoints to measure vector dimensions.

The plugin owns model discovery, catalog-family ordering, authentication, and
direct transport validation. Eligibility comes from live catalog capabilities:
active chat models must support tools, text input and output, and expose a
`system.ai` service identity. Context and output limits come from the catalog,
with missing limits filled from an exact native OpenCode model match. Models
without either source of limits remain unavailable for discovery.

The provider classifies the union of ready, eligible models across profiles
after applying `allowedModels` and resolving configured model overrides. Each
canonical service counts once, even if several profiles can serve it. The
catalog cannot add a route that discovery did not authorize. Fast and Economy
are relative to this inventory. Capability selectors use the catalog's public
measured levels: a model cannot become Frontier just because it is the only
available model. Older feeds without level metadata retain their tier filters
but cannot establish a stronger model for an upgrade.

Set `includeSelectors` when the AI Decide plugin is installed:

```json
{
  "plugins": [
    {
      "package": "@dbx-tools/opencode-model-provider",
      "options": {
        "includeSelectors": true,
        "profiles": ["PRIMARY", "SECONDARY"]
      }
    },
    {
      "package": "@dbx-tools/opencode-ai-decide",
      "options": { "profiles": ["PRIMARY", "SECONDARY"] }
    }
  ],
  "model": "databricks/auto"
}
```

The provider waits up to 2.5 seconds for Unity Gateway before falling back to
the serving endpoint inventory. Discovery continues in the background for up
to 45 seconds total. A running server adds gateway-only models as each profile
responds. A one-shot listing can omit them until then. Early Databricks prompts wait for
initial discovery and registry publication, including pending gateway services,
instead of failing a persisted selection as an unavailable route. Prompts for
other providers are not held by this discovery gate.

With `includeSelectors`, the provider keeps the Databricks registry
empty until the AI Decide plugin has completed authentication and installed its
resolution hooks. It then publishes the selectors ahead of the concrete models
in one registry update. Clients therefore cannot cache a concrete model as the
initial default or observe a selector that has no ready resolver. `dbx opencode`
enables this option and selects `databricks/auto` automatically.

Unified Responses supports translation across model families; the catalog's
native `responses` and `apply_patch` flags are not eligibility requirements.
Claude, Grok, Gemini, and open-source families can participate without those
native features. The plugin does not keep a publisher or model allowlist. It
does not import the AppKit model gateway.

Native catalog models retain their public IDs, request settings, and modes.
The plugin derives service aliases from the catalog's upstream `modelID`,
not the public picker ID. A Fast entry can name a direct fast service or use
the catalog's base-service priority setting; the plugin does not infer either
from its name. No per-model alias list is needed; explicit OpenCode model
overrides still take precedence.

Before a Unified Responses request leaves the process, the plugin validates the
resolved service alias and normalizes tool schemas that use top-level `oneOf`,
`allOf`, or `anyOf` into equivalent object-root shapes Claude accepts. This
covers the flat `tools[].parameters` of Responses function tools as well as
nested `function.parameters` and `input_schema`. When a
schema cannot be normalized, the request stays unchanged so AI Decide can still
see the upstream model-specific `400` and fail over if its retry policy allows
another candidate.

When OpenCode replays history, the provider omits encrypted Claude reasoning
items because they depend on the original prompt, tool list, and message prefix.
This does not disable reasoning for the new response. Unified Responses also
limits historical function names to 1–64 characters, even when it accepts a
longer tool definition. The provider gives out-of-range names a stable short
label only in the outgoing history. Tool definitions, call IDs, arguments,
results, and the stored session are unchanged.

## Authenticate retained native model IDs

To use native `system.ai.*` picker entries with profile-managed authentication,
set `nativeProfile` to one of the explicitly configured `profiles`:

```json
{
  "profiles": ["PRIMARY", "SECONDARY"],
  "nativeProfile": "SECONDARY"
}
```

Place these options on the provider plugin, not the AI Decide plugin. Matching
active, tool-capable text models retain their public IDs, variants, and mode
bodies, while using the selected profile's live discovered service, Unified
Responses transport, and refreshed authentication headers on each request.
This also replaces a family-native driver that would otherwise send a different
authentication format to the Responses endpoint.

Native services absent from that profile's allowed live inventory are disabled;
stale requests fail explicitly instead of using another profile or saved key.
Registry refreshes update these bindings. Custom IDs and disabled models remain
unchanged. Without `nativeProfile`, retained models keep their configured
transport and credential ownership.

## Select a profile-scoped model

With the example configuration, select one profile explicitly.

```sh
opencode run --model databricks/primary/databricks-gpt-6-luna "Review this repository."
```

## Observe direct requests

A local companion can subscribe to `dbx-tools:opencode:inference:v5` and
`dbx-tools:opencode:routing:v5` with `node:diagnostics_channel`. Neither
channel requires the model gateway. With no inference subscriber the provider
does not wrap response bodies. The provider does not write telemetry to disk.

Each observation contains `event`, a version 5 `ModelEvent` from
`@dbx-tools/shared-model`. The channel suffix always matches the event
version. A changed primary target also includes `previous` with `actualModel`
and the zero-based `profileIndex` on `attempt.started`. Primary retries share
a request ID. A new tool step starts a new request; titles and compactions are
independent and never change the previous primary target. Only actual
dispatches count, not local cooldown responses. AI Decide attempts use the
routing channel and do not contribute inference tokens.

The feed reports model names, timings, outcomes and observed counts, not
prompts, responses, credentials, workspace URLs, profile names or session IDs.
Delivery is bounded and best effort. A `gap` signals lost observations; there
is no replay. Use the Lakebrain OpenCode companion to forward events to Ops.
