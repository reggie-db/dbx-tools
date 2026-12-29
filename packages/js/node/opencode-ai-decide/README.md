# @dbx-tools/opencode-ai-decide

Native OpenCode plugin that adds AI Decide - Auto plus one selector for each
eligible catalog-owned objective tier over the Databricks models already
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
lists, or dbx-tools-owned tier mappings.

`includeSelectors` makes the provider keep its model registry empty until AI
Decide has completed authentication and installed every resolution hook. The
provider then publishes the selectors and concrete models in one registry
update and recomputes both when late gateway models arrive. This avoids a
client observing only a
concrete model while AI Decide is loading, or observing an Auto selector before
its resolver is ready. The AI Decide plugin keeps an idempotent selector
transform for direct installations that do not use `dbx opencode`; both
transforms use the provider-owned selector definitions.

The menu starts with one objective-ranked representative per family, tier,
and transport, then adds useful quality, speed, price, freshness, and context
tradeoffs within those tiers. Current-model affinity is retained when
eligible. The default ceiling is 24 models; the final menu also fits the AI
Decide limits of 255 model/effort choices and 32 KiB. Byte compaction can reduce
the menu further. All supported reasoning efforts remain available for each
retained model.

Auto can choose any compatible model, including one without a measured
capability level. It uses the catalog descriptions and `use_cases` for guidance.
If you need a minimum capability, select a measured tier such as Advanced or
Frontier. Fast and Economy optimize speed and cost; neither implies a capability
level. Reasoning effort is a separate choice within a model.

An explicit selector limits both the initial decision and recovery to its
members. A pinned concrete model bypasses automatic selection and substitution.

AI Decide receives the current request, canonical Databricks model identities,
model capabilities and limits, catalog scores, and recent runtime health. Equivalent profile-scoped copies share one routing
candidate so duplicate profiles do not crowd the model menu; copies whose
capabilities, limits, variants, or transport differ remain distinct. It resolves
the chosen native provider/model reference before inference.

Routing defaults to one decision per session. Later user messages and Paseo agent
notifications reuse the same model, reasoning effort, and healthy profile to
preserve prompt caches. A new selector, an unavailable route, or an explicit model
upgrade can change the choice. Set `routingMode` to `turn` to reconsider each
user turn. `adaptive` currently follows the same rule as `turn`. In `step` mode,
a completed assistant step or compaction starts a new decision, but a retry
keeps the current step's ranking.

Compaction prefers the current healthy model; title generation uses the first
healthy compatible model. Neither replaces the primary decision. OpenCode keeps
one model for each compaction, so a rate-limited compaction waits for OpenCode's
native retry delay instead of failing over. Idle, interruption, a superseding
turn or plugin disposal invalidates pending primary decisions.

Each new decision publishes a structured selection record under `dbx-tools.ai-decide.selection` in session
metadata. The shared payload includes the requested selector, the concrete
model, the user-turn ID, and the routing observation. Selection records are not
published as synthetic session input because OpenCode delivers synthetic
messages to the model as user input, including messages queued with
`resume: false`.

## Retry behavior

A router decision has one `routingTimeoutMs` deadline (10 seconds by default)
across all configured profiles. A connection reset, other recognized network
failure, timeout, HTTP 408, 429 or server error can move the decision to the
next profile if time remains. Only the routing request is retried. Completed
tool calls and their results stay in the session. Each profile gets at
most one attempt. Later decisions start with the last working profile. An
invalid success response is not a reason to try another profile.

A `403` for a missing `ai-functions` scope is not retried and does not move to
another profile. The error names the scope and keeps the status and request ID,
without repeating the upstream body. Add `ai-functions` to the configured
credential's scopes and sign in again.

After native compaction removes every user message, the latest non-blank summary
stands in as the routing request, marked as context rather than a new
instruction. Any real user message takes precedence. System and tool output never
count as a request.

For inference, the default recovery budget is three retries (`maxRetries`) and
30 seconds from the first failure (`retryBudgetMs`) per primary step. Both
immediate switches and waits count. Set either to zero to stop automatic
inference retries. OpenCode's own retry limit still applies.

A short upstream hint can keep the same profile and model for up to two waits.
`retryWaitMs` defaults to 15 seconds per hint; zero disables these affinity
waits. Otherwise the plugin tries compatible copies of that model on other
profiles, then ranked alternatives. It can request one fresh decision if the
ranking runs out. Each retry checks the current registry, attachment support,
selector and any applied upgrade floor before sending.

During failover, a model that would have to compact the session immediately ranks
behind every healthy model that fits. A fresh decision is offered only the models
that fit, and the others stay as last-resort choices within the same retry and
decision budgets. The plugin uses the
latest successful Databricks step's input, cache reads and writes, output and
reasoning, plus an estimate of subsequent content. A completed checkpoint resets
the estimate. OpenCode 2.4.5 reserves 15% of the smaller input or context limit,
rounded down, with a minimum reserve of 16,000 tokens for windows of at least
32,000. The plugin uses those defaults because the host doesn't expose its full
prompt estimate or `compaction.auto` and `compaction.buffer` overrides.

An unavailable route cools down for other automatic requests in the process. Longer
upstream hints extend the cooldown. An explicit successful request clears it.
If every compatible route is cooling, OpenCode can wait once for the earliest
recovery within budget. The plugin does not send inference during that wait.
On exhaustion, session metadata `dbx-tools.ai-decide.recovery` records the
reason, retry count and, when known, `retryAt` in Unix milliseconds. An empty
compatible inventory is reported separately.

The plugin does not switch after the failed attempt has published assistant content
or tool calls. Genuine authentication, request-validation, content-policy
errors, and user cancellation remain visible instead of triggering model
substitution. A Databricks per-endpoint `403` that says the endpoint's rate
limit is `0` is treated as model availability, not a credential failure, so
routing can cool down that exact model identity and retry another candidate.
Schemas that still reach a Claude request with a top-level `oneOf`, `allOf`, or
`anyOf` exclude that service, driver and transport for this step only. This
skips equivalent profile copies without marking the model unavailable to other
sessions. If no alternative exists, the original schema error remains visible.

These are overlapping task-aware tiers, not fixed model buckets. A model
generation number is not a quality score. Missing evidence remains unknown,
and ranks are compared only within the same domain or benchmark and variant.
Selection is probabilistic; bounded prompts and untrusted-content instructions
do not guarantee immunity to routing prompt injection.

This package does not import the AppKit model gateway. It uses the shared
Databricks AI Decide transport and bounded decision primitive from
`@dbx-tools/model`.

## Request a stronger model

During an active routed turn, the agent can call `request_model_upgrade` with a
nonblank `reason`, or the user can run:

```text
/upgrade-model The task needs deeper planning and cross-package changes.
```

Both reserve one upward-only upgrade per user turn. The next safe primary step
uses a different canonical model at or above the next measured capability level
available within the same selector. The tool is offered only when the current
level is known and a compatible, healthy model has a strictly higher level.
Missing measurements, fallback memberships and display order never establish
strength. In session mode the upgrade and its capability floor persist across
later turns and
availability fallbacks, including after conversation compaction. Selection
metadata records the reason and source.

An upgrade waits for a successful assistant-step boundary. It never interrupts,
replays partial output, injects a user message, or starts an idle session. Requests
outside an active routed turn, repeated requests, and requests without an eligible
stronger pool fail visibly. A pending upgrade can remain unapplied if the turn
ends or fails before a safe boundary.

## Routing context and uncertainty

A reference such as `TASK-2` in the latest actual user request adds a bounded,
read-only projection of the local Backlog task's title, status, description, and
acceptance-criteria count. The loader uses the nearest `backlog.config.yml`, reads
at most three references, skips ambiguous or unreadable tasks and files over
256 KiB, and never fetches remote issues. Task text is untrusted referenced data;
it is reduced before candidate metadata when fitting the 32 KiB request budget.

Model support is summed across efforts and routes before choosing an effort.
Observations retain the raw service choice alongside the resolved selection.
When the top two aggregate models are close or service confidence is low, the
uncertainty policy prefers the higher measured capability level of those two.
If either level is unknown or both are equal, the probability winner stays first.
It cannot escape a tier-specific selector. For example, disable both uncertainty
triggers while retaining aggregate-model selection:

```json
{
  "plugins": [
    "@dbx-tools/opencode-model-provider",
    {
      "package": "@dbx-tools/opencode-ai-decide",
      "options": { "probabilityMargin": 0, "confidenceThreshold": 0 }
    }
  ]
}
```

The owning schema defaults to a probability margin of 0.1 and a confidence
threshold of 0.6. `AI_DECIDE_UNCERTAINTY_MARGIN` and
`AI_DECIDE_UNCERTAINTY_CONFIDENCE_THRESHOLD` configure the same fields through
the environment. Selection observations identify uncertainty interventions.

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

## Observe selector retries

The model provider publishes AI Decide attempts on its routing diagnostics
channel. Attempts for the same decision share a request ID. The profile index
identifies the router client, not necessarily the profile that serves the
selected model. Local cooldown responses do not count as upstream attempts.
