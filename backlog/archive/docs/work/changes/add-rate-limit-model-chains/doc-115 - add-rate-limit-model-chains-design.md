---
id: doc-115
title: add-rate-limit-model-chains - design
type: other
created_date: '2026-12-11T22:44:27Z'
updated_date: '2026-12-23T18:08:38Z'
---
> Imported supporting material for [TASK-2](../../../../../archive/tasks/task-2%20-%20Add-rate-limit-model-chains.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See `proposal.md` for motivation and `specs/rate-limit-model-chains/spec.md` and `specs/model-gateway-events/spec.md` for observable behavior.

The CLI's `ModelGatewayCliOptionsSchema` and runtime `ModelGatewayOptionsSchema` in `@dbx-tools/shared-model-gateway` generate Commander options, environment lookup, service arguments, and help. `@dbx-tools/cli-args` already supports repeated array flags and serializes each item back into a flag/value pair. `DatabricksModelRegistry` consumes one effective catalog and uses `@dbx-tools/model` selection. `ProfileFallback` owns 429 parsing, profile order, and workspace/model cooldowns, including the AI SDK translation fetch path. `adaptInferenceReasoning` uses `@dbx-tools/model` catalog/learned effort ladders. `@dbx-tools/appkit` exports `openEventStream`, `writeEvent`, and `responseAbortSignal`. The gateway already applies the same access middleware before all standalone routes.

A read-only pass over `~/Library/Application Support/dbx-tools.cli-model-gateway/service.log` (approximately 12.26 million lines in the observed snapshot) found 1,525 `model profile rate limited` entries: 1,482 used a 60,000 ms `Retry-After` header, 42 used the 60,000 ms workspace-token-window inference, and one used a 15,000 ms generic default. 1,517 entries described workspace input tokens per minute, seven long-context tokens per minute, and one another category. The primary profile accounted for 1,116 of these entries, the secondary for 409; these are event counts, not independent requests or rate-limit durations. The log has no per-request timestamps, so it does not justify a claim about burst length or a percentile-based cooldown. The 60-second fallback is grounded in the observed header/window and leaves upstream timing authoritative.

## Goals / Non-Goals

**Goals:**

- Preserve one source of truth for model resolution, effort adaptation, profile retry timing, and generated CLI/service options.
- Make chain state per runtime identity and model, while leaving concrete-model requests unchanged.
- Allow subscribers to observe high-volume operational events without writing prompts or metrics to gateway-owned storage and without slowing inference.

**Non-Goals:**

- A general workflow language, health ranking, cost-based routing, or retries for errors other than 429 and the existing same-model compatibility retry.
- Replaying a partly completed stream, carrying conversation state between models, or inventing quantitative reasoning-effort percentages absent from published metadata.
- A GraphQL server, persisted metric store, durable event replay, or cross-process distributed cooldown coordination. An external subscriber can add these independently.

## Decisions

### 1. Configuration is a repeatable schema-owned string declaration

Use `rateLimitFallbackModel` as a repeated string option in both owning option schemas, derived as `--rate-limit-fallback-model <value>` by `@dbx-tools/cli-args`. Parse each string with one shared Zod-backed declaration parser into `{name, members}`; require two or more distinct member names and an unambiguous, nonempty virtual name. This keeps the CLI, programmatic runtime, and service argument round-trip on the same serialized representation. Validate duplicate chain names before gateway construction. Reject collisions with built-in IDs and, after discovery, live endpoint IDs/aliases, including the accepted `dbx/` and `databricks/` prefixes. Do not add an alternate CLI parser or handwritten `service install` flags.

Resolve member queries against one primary-principal catalog snapshot using existing exact-ID/alias precedence and `@dbx-tools/model` fuzzy ranking. Reject no match, indistinguishable top matches, a match to a non-chat endpoint, or two member queries resolving to the same concrete ID. Do this lazily at model-list/inference time so an AppKit principal and temporary discovery failure are not frozen at process startup. Return a clear error for a declaration that is unavailable to that principal; do not auto-repair its order or select a different endpoint. A catalogue refresh can make it valid again.

Alternative: put a chain directly into `--model` or accept one implicit unnamed list. That loses independently selectable virtual IDs and makes existing model selection ambiguous.

### 2. One gateway coordinator combines model order with profile fallback

Intercept an exact configured virtual ID before normal registry resolution. For each eligible member, build a fresh route and adapted body from the immutable normalized client request. Use `resolveRoute` to preserve feature requirements and the current transport (`fetchDatabricks` or `translateGatewayRequest`) rather than changing profile-specific request URLs, auth, or translation. The route already replaces the outbound body model with the concrete target; return the concrete upstream model in the response body, plus chain-specific selected-model and rung headers for clients that cannot inspect a stream.

Refactor the owning `ProfileFallback` to provide a non-waiting chain attempt result alongside its existing waiting concrete-model behavior. It must distinguish an actual final 429 from "all profiles already cooling," expose the earliest recovery deadline, and preserve response cancellation, profile-scoped reauthentication, and current ordinary-call semantics. A chain first exhausts a member's eligible profiles, then advances to the next member starting at the primary profile. A single-profile gateway uses the same cooldown owner. In an embedded AppKit gateway without explicit profiles, bind the current execution-context client and scope cooldown to its principal as well as workspace and model; explicit configured profiles retain the existing workspace/model sharing rule. Never pool a request-bound user's 429 across other principals.

If a member cannot preserve required features, skip it without sending a degraded request; if no compatible member remains, return a feature error rather than claiming rate-limit exhaustion. Non-429 failures stop the chain, except the existing one-time same-model reasoning compatibility retry. Abort stops all later attempts. No fallback occurs after a successful response stream begins. This avoids duplicate paid work and partial response corruption.

Alternative: call the existing blocking `ProfileFallback.request()` repeatedly. It sleeps when all profiles are cooling, preventing the lower member from being used. A second independent cooldown map would drift from the existing owner's state.

### 3. Effort mapping reuses published and learned ladders

Each attempt calls `adaptInferenceReasoning` for the concrete target on the original unadapted request. The existing `@dbx-tools/model` adapter keeps an exact supported effort or chooses the nearest supported effort at or below the requested label, with its documented default/disable handling. Thus `xhigh` becomes `high` for a target advertising `low, medium, high`. An upstream unsupported-effort 400 can update the learned ladder and retry that same member once, as today. Do not reinterpret an already adapted `high` as the user's original intent for a later attempt. Existing temperature and feature-preserving protocol adaptation also run per candidate.

Alternative: calculate relative percentile across each model's listed effort labels. Labels do not publish quantitative token-budget ranges, so numeric overlap (for example, 60-80% against 75-100%) would be an invented claim. The existing ordinal adapter meets the example without another math library.

### 4. Recovery is demand-driven, short-lived, and nonblocking for chains

Honor a valid `Retry-After` header, then JSON `retry_after`, then the existing 60-second recognized workspace-token or 15-second generic fallback. Reuse the current per-workspace/model state; derive a member's eligibility from profile deadlines rather than keep a second virtual-model timer. While a chain's preferred member is cooling, later requests can attempt its available secondary profile or move to the next member without sleeping. On expiry, permit one half-open probe per scoped workspace/model; concurrent requests skip the probing identity and can continue to other eligible choices. Success clears its deadline; a new 429 renews it. Bound memory by removing expired entries and using only configured/discovered model keys. If every compatible attempt is unavailable, synthesize a protocol-safe 429 with the earliest known retry interval (and `Retry-After`), without making a paid call or waiting. Concrete-model requests keep their current wait behavior.

Alternative: hard-pin a chain to its lower member for a fixed hour or add a persistent cache. This delays recovery when the server explicitly reports a 60-second window and introduces durable state that may outlive credentials or server restarts. `@dbx-tools/cache` supports TTL storage but does not own HTTP rate-limit recovery or half-open transport admission; the existing `ProfileFallback` does.

Programmatic callers can refine this behavior with one Zod-owned
`rateLimitFallbackRules` object without expanding the CLI. Its `flow` fields
default to the behavior above: profile fallback and model fallback enabled, and
cooling targets skipped. Disabling profile fallback restricts each member to
the first configured profile. Disabling model fallback restricts a request to
the first member. Disabling cooldown skipping waits for an eligible cooling
target. These rules do not turn non-429 errors into fallback signals, permit
mid-stream replay, or bypass cancellation and the existing same-model
compatibility retry.

Cooldown policy fields merge in this order: global `cooldown`, configured
profile name (`default` for an unnamed profile), resolved model id with the
configured member query as fallback, then the last matching exact
model/profile target. Later scopes replace only fields they provide. A valid
`Retry-After` header precedes JSON `retry_after` when upstream hints are
preferred; ignoring hints selects the local recognized workspace-token or
generic duration. The final duration is clamped to the resolved minimum and
maximum. Every individual duration is a nonnegative integer capped at one hour,
and a merged minimum greater than its maximum is rejected.

### 5. Opt-in memory-only events use SSE and a typed in-process hook

Add `events: boolean` (default `false`) to the owning gateway option schema, exposed as `--events` for the CLI. Publish `GET /v1/events` only when enabled (under the AppKit plugin base path when embedded). Apply the existing gateway bearer/loopback middleware before opening the stream. Reuse `@dbx-tools/appkit` SSE helpers; no GraphQL dependency is needed for one-way, typed notifications. An in-process `subscribe` API on the gateway permits another collector to consume the same events without HTTP or a new package dependency. A future GraphQL/metrics adapter can subscribe to this API outside the gateway.

Define a strict, versioned discriminated Zod event schema in `@dbx-tools/shared-model-gateway`: `request.started`, `attempt.completed` (including HTTP status and attempt reason), `cooldown.changed`, `chain.moved`, `request.completed` (when response headers are available or a pre-header failure/abort is classified), `snapshot`, and `gap`. Assign a process-local random correlation ID and sequence number, monotonic duration in milliseconds, virtual chain and rung, concrete foundation model label, profile index, outcome, and usage only when the transport already reports it. The schema is an explicit allowlist. Do not include request content, identity, URL, profile name, auth data, upstream response/error body, or arbitrary headers. Custom endpoint names can contain private text: replace them with a process-local opaque label or omit them. Snapshot counters since process start (logical requests and upstream attempts per safe model label/status) let late subscribers start without disk replay. Instance ID plus sequence distinguishes restart from drops; reconnect gets a fresh snapshot, not historical events.

Apply this lifecycle once at the gateway inference boundary for concrete Chat,
Responses, Anthropic Messages, embeddings, Smart Router, AI Decide, and named
chains. Chain traversal adds attempt, cooldown, and movement events to that
single lifecycle rather than starting a second request. Telemetry must not
buffer, tee, or consume a response body. Consequently, `request.completed`
describes gateway dispatch and headers, not actual completion of a streaming
body.

Use a bounded per-subscriber queue and `write()` backpressure handling. Dispatch
subscriber callbacks from a later event-loop turn, never from the inference
publisher's call stack, and never await callback promises or network drain. A
stalled subscriber gets a `gap` indication and disconnect; never block the
publisher or grow a queue without limit. SSE JSON serialization and writes
belong to the subscriber dispatch, not the request path. Isolate synchronous
and asynchronous subscriber failures. Retain at most one callback promise in
flight per subscriber; its bounded queue continues accepting events until that
promise settles or the queue overflows. Dispose subscriptions and queued events
on disconnect/shutdown.

When disabled, do not allocate an instance id, event envelope, timestamp, queue,
or dispatch. When enabled without subscribers, retain only bounded process-local
snapshot counters and do not construct detailed events. Do not add event
history, replay storage, filtering, persistence, polling, or heartbeat work;
consumers own filtering, aggregation, and storage. Same-process callbacks cannot
be preempted: a synchronous callback can still block the JavaScript event loop
when its scheduled turn runs, so this is best-effort isolation rather than a
zero-overhead or total-isolation claim. Existing 429 and upstream error warnings
remain; log a concise chain movement, but keep routine attempt events off disk.
Test publish/close/backpressure with controlled dispatch and writes, not
elapsed-time assertions.

Alternative: add GraphQL subscriptions or `PostgresTopicBus`. Neither is necessary for a single one-way live feed; the latter brings a database and persistence lifecycle contrary to the requested opt-in, disk-free observation.

## Risks / Trade-offs

- **Fuzzy matches change after catalogue refresh** → Resolve from one snapshot per operation, reject ambiguous or duplicate concrete matches, report the chosen concrete IDs through authorized events and response metadata.
- **Fallback model has fewer tools, modalities, or context tokens** → Advertise conservative intersection and known minimum limits, skip incompatible members, preserve original payload, and never truncate content silently. Unknown limits are not asserted as numeric facts.
- **High traffic probes immediately after expiry** → One half-open in-flight attempt per scoped identity; concurrent requests continue to other profiles or rungs.
- **Process-local cooldowns and counters diverge across replicas or reset on restart** → Document the instance-local scope and snapshot instance ID; no durability or global rate-limit claim.
- **An SSE subscriber is slow or disconnected** → Bounded queue, gap/disconnect signaling, prompt cleanup, and no retry coupling to inference.
- **An identifier might encode private data** → Allowlist event fields and pseudonymize custom endpoint names; keep existing warning/error log policy separate from the event payload.

## Migration Plan

1. Ship with chains absent and events disabled by default; existing model requests, service settings, and log behavior remain unchanged.
2. Add a chain via the repeated option and test with a loopback gateway before changing any installed service. Enabling `--events` creates only the authenticated stream; subscribers decide their storage destination.
3. To roll back, remove the chain and/or `--events` from service configuration and restart. No data migration or cleanup is required; cooldown and event counters are process-local.
