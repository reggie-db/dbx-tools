# @dbx-tools/opencode-ai-decide

Native OpenCode plugin that adds AI Decide - Auto plus one selector for each
eligible catalog-owned objective group over the Databricks models already
registered in OpenCode.

## Configure AI Decide

```json
{
  "plugins": [
    {
      "package": "@dbx-tools/opencode-model-provider",
      "options": { "includeSelectors": true }
    },
    "@dbx-tools/opencode-ai-decide"
  ],
  "model": "databricks/auto"
}
```

The provider plugin must appear first. AI Decide reads OpenCode's active model
registry and the provider's live catalog metadata. It publishes Auto plus one
selector for every objective definition that has an accessible member. Stable
selector IDs, membership, descriptions, additions, and removals come directly
from the catalog. There are no fixed model names, version floors, publisher
lists, or dbx-tools-owned group mappings.

`includeSelectors` makes the provider keep its model registry empty until AI
Decide has completed authentication and installed every resolution hook. The
provider then publishes the selectors and concrete models in one registry
update after discovery completes. This avoids a client observing only a
concrete model while AI Decide is loading, or observing an Auto selector before
its resolver is ready. The AI Decide plugin keeps an idempotent selector
transform for direct installations that do not use `dbx opencode`; both
transforms use the provider-owned selector definitions.

The menu starts with one objective-ranked representative per family, group,
and transport, then adds useful quality, speed, price, freshness, and context
tradeoffs within those groups. Current-model affinity is retained when
eligible. The default ceiling is 24 models; the final menu also fits the AI
Decide limits of 255 model/effort choices and 32 KiB. Byte compaction can reduce
the menu further. All supported reasoning efforts remain available for each
retained model.

Auto considers every eligible catalog group and includes each group's catalog
description and non-exhaustive `use_cases`. A group-specific selector restricts
selection and retries to accessible members of that exact group, and supplies
that group's description, use cases, rule, and fallback rule as routing
guidance.

AI Decide receives the current request, canonical Databricks model identities,
the cross-family ladder, model capabilities and limits, catalog scores, and
recent runtime health. Equivalent profile-scoped copies share one routing
candidate so duplicate profiles do not crowd the model menu; copies whose
capabilities, limits, variants, or transport differ remain distinct. It resolves
the chosen native provider/model reference before inference.

Routing defaults to one decision per user turn. The decision prompt prefers the
current model and reasoning effort when they remain sufficient, and the same
healthy profile is retained to preserve prompt caches. Greater capability needs,
selector restrictions, or unavailable routes can override that preference.

Each new decision publishes the
structured selection record under `dbx-tools.ai-decide.selection` in session
metadata. The shared payload includes the requested selector, the concrete
model, the user-turn ID, and the routing observation. Selection records are not
published as synthetic session input because OpenCode delivers synthetic
messages to the model as user input, including messages queued with
`resume: false`.

When a model returns an availability failure, automatic routing temporarily
excludes that exact configured model identity within the running process. Other
profile-scoped copies of the same model are tried first, followed by the next
highest-probability choice from the current AI Decide response, without making
another router call when those ranked alternatives remain eligible. If returned
probabilities are absent or the choices become stale, the plugin makes a fresh
decision over currently available candidates. Native retries rebuild the request
for the remaining candidate without an added retry
delay; an unavailable model cannot retain turn or session affinity. The
cooldown honors a longer upstream retry hint, expires automatically, and clears
when a successful explicit request proves the model has recovered.

When every eligible route is cooling, the plugin lets OpenCode wait once until
the earliest cooldown expires, then retries without sending requests during the
cooldown. It still respects OpenCode's hard retry limit; repeated exhaustion
remains visible as an availability error. When no compatible models are
registered, the error distinguishes that condition from temporary cooldowns.

It does not switch after the failed attempt has published assistant content
or tool calls. Genuine authentication, request-validation, content-policy
errors, and user cancellation remain visible instead of triggering model
substitution. A Databricks per-endpoint `403` that says the endpoint's rate
limit is `0` is treated as model availability, not a credential failure, so
routing can cool down that exact model identity and retry another candidate.
Schemas that still reach a Claude request with a top-level `oneOf`, `allOf`, or
`anyOf` are also treated as model-specific incompatibilities so routing can fail
over when normalization was not possible.

These are overlapping task-aware groups, not fixed model buckets. A model
generation number is not a quality score. Missing evidence remains unknown,
and ranks are compared only within the same domain or benchmark and variant.
Selection is probabilistic; bounded prompts and untrusted-content instructions
do not guarantee immunity to routing prompt injection.

This package does not import the AppKit model gateway. It uses the shared
Databricks AI Decide transport and bounded decision primitive from
`@dbx-tools/model`.

## Run a selector

Selectors remain under the base Databricks provider even when real models have
profile-scoped IDs.

```sh
opencode run --model databricks/auto "Implement the current task."
```

## Repeat the live routing smoke test

From the repository, supply explicit configured profiles to run eight prompt
types through every eligible selector. With five selectors this makes 40 paid
AI Decide calls but does not run the selected inference models.

```sh
DATABRICKS_PROFILES='PRIMARY,SECONDARY' \
  NODE_ENV=test bun test --isolate --timeout=0 \
  packages/js/node/opencode-ai-decide/test/selection.smoke.test.ts
```

The test reports concrete models, efforts, confidence, and request bytes. It
checks protocol and catalog membership, not answer quality or an exact expected
model name. Its catalog-only discovery omits models with missing limits;
OpenCode itself can fill those limits from its native catalog.
