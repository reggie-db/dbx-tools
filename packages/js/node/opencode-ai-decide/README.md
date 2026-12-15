# @dbx-tools/opencode-ai-decide

Native OpenCode plugin that adds AI Decide - Auto, AI Decide - Prophet,
AI Decide - Elite, AI Decide - Jackal, and AI Decide - Grunt over the
Databricks models already registered in OpenCode.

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
registry and the provider's live catalog metadata. It builds one dynamic ladder
per model family from catalog quality-score bands and the actual registered
transport. Thinking, balanced, fast, and unclassified models remain distinct.

The bands follow the relative distribution of published quality scores;
unscored models remain unclassified instead of inheriting a band from their
names. Explicit caller-supplied classes remain supported by the shared selector.
Each rung selects its representative from current quality profiles, rankings,
task benchmarks, release and update dates, latency, throughput, and price. There
are no fixed model names, version floors, or publisher lists.

`includeSelectors` makes the provider keep its model registry empty until AI
Decide has completed authentication and installed every resolution hook. The
provider then publishes the selectors and concrete models in one registry
update after discovery completes. This avoids a client observing only a
concrete model while AI Decide is loading, or observing an Auto selector before
its resolver is ready. The AI Decide plugin keeps an idempotent selector
transform for direct installations that do not use `dbx opencode`; both
transforms use the provider-owned selector definitions.

The menu starts with one objective-ranked representative per family, class,
and transport, then adds useful quality, speed, price, freshness, and context
tradeoffs within those groups. Current-model affinity is retained when
eligible. The default ceiling is 24 models; the final menu also fits the AI
Decide limits of 255 model/effort choices and 32 KiB. Byte compaction can reduce
the menu further. All supported reasoning efforts remain available for each
retained model.

The selector objective controls the evidence order within each rung and the
final task-aware decision:

- Auto balances quality, cost, speed, and freshness.
- Prophet prioritizes quality evidence, benchmarks, and freshness.
- Elite prioritizes task benchmark evidence and engineering quality.
- Jackal prioritizes measured speed among capable models.
- Grunt prioritizes catalog price among capable models.

AI Decide receives the current request, the cross-family ladder, model
capabilities and limits, catalog scores, and recent runtime health. It resolves
the chosen native provider/model reference before inference. Routing defaults to
one decision per user turn. Each new decision publishes the structured selection
record under `dbx-tools.ai-decide.selection` in session metadata. The shared
payload includes the requested selector, the concrete model, the user-turn ID,
and the routing observation. Selection records are not published as synthetic
session input because OpenCode delivers synthetic messages to the model as
user input, including messages queued with `resume: false`.

When a model returns an availability failure, automatic routing temporarily
excludes that exact configured model identity within the running process. Other models and profile-scoped
copies remain eligible. Native retries rebuild the request for a remaining
candidate without an added retry delay; an unavailable model cannot retain
turn or session affinity. The cooldown honors a longer upstream retry hint,
expires automatically, and clears when a successful explicit request proves
the model has recovered.

Fallback stops when no eligible candidate remains. It also respects the host's
retry budget: OpenCode 2.4.5 permits at most ten retries per step, even when the
catalog has more candidates. This plugin does not patch that framework limit.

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

From the repository, supply explicit configured profiles to run six prompt
types through all five selectors. This makes 30 paid AI Decide calls but does
not run the selected inference models.

```sh
DATABRICKS_PROFILES='PRIMARY,SECONDARY' \
  NODE_ENV=test bun test --isolate --timeout=0 \
  packages/js/node/opencode-ai-decide/test/selection.smoke.test.ts
```

The test reports concrete models, efforts, confidence, and request bytes. It
checks protocol and catalog membership, not answer quality or an exact expected
model name. Its catalog-only discovery omits models with missing limits;
OpenCode itself can fill those limits from its native catalog.
