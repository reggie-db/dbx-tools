---
id: doc-117
title: add-rate-limit-model-chains - specs/model-gateway-events/spec
type: specification
created_date: '2026-12-11T22:44:28Z'
updated_date: '2026-12-23T18:08:39Z'
---
> Imported supporting material for [TASK-2](../../../../../../../archive/tasks/task-2%20-%20Add-rate-limit-model-chains.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Provides an opt-in, live model-gateway operations feed so authorized subscribers can collect request, retry, status, and model-chain statistics without parsing logs or requiring gateway-owned persistent storage.

## ADDED Requirements

### Requirement: Event publication and subscription are opt-in

The gateway SHALL accept an event-feed setting that is disabled by default. When enabled, it SHALL offer a standard SSE subscription route and an in-process subscription hook; when disabled, it SHALL expose neither a public stream nor a requirement to configure a metrics backend.

#### Scenario: Default gateway

- **WHEN** no event setting is provided
- **THEN** the gateway does not publish the event subscription route and continues normal inference and warning/error logging

#### Scenario: Enabled subscription

- **GIVEN** the event setting is enabled
- **WHEN** an authorized client subscribes to the event route
- **THEN** it receives named, JSON-encoded SSE events as gateway activity occurs
- **AND** an in-process subscriber can observe the same typed event contract without an HTTP connection

### Requirement: Subscription has the gateway access boundary

The SSE route SHALL use the same listener access policy as other gateway routes. It SHALL NOT publish prompts, responses, message or tool content, credentials, tokens, headers, user or profile names, workspace URLs, upstream request IDs, or unrestricted error bodies.

#### Scenario: Unauthorized remote subscriber

- **GIVEN** the gateway requires a bearer token for a non-loopback peer
- **WHEN** that peer connects to the event route without the token
- **THEN** the connection is rejected before any event or stats snapshot is sent

#### Scenario: Runtime contains sensitive data

- **GIVEN** an inference request includes personal content or credentials
- **WHEN** the gateway emits operational events
- **THEN** the payload contains only the allowlisted operational fields
- **AND** custom endpoint identifiers that could encode private data are omitted or replaced with process-local opaque labels

### Requirement: Every inference has one event lifecycle

The feed SHALL expose one logical lifecycle for every gateway inference, including concrete Chat, Responses, Anthropic Messages, and embeddings requests, Smart Router, AI Decide, and named model chains.

#### Scenario: Concrete and virtual routes

- **WHEN** inference uses any supported concrete protocol, Smart Router, or AI Decide
- **THEN** the feed emits exactly one request start and one request completion
- **AND** every upstream response before the returned response is represented as an ordered attempt

#### Scenario: Chain uses the gateway lifecycle

- **WHEN** a named model chain traverses profiles or members
- **THEN** its attempts, cooldowns, and movement belong to one request lifecycle
- **AND** chain handling does not emit a second start or completion

### Requirement: Events describe every upstream attempt

The feed SHALL expose versioned, validated events sufficient to count gateway requests by model, upstream attempts by model and status, same-model compatibility retries, profile fallback, model-chain movement, cooldown changes, dispatch outcomes, and observed usage where available. Missing usage SHALL remain unknown rather than becoming zero.

#### Scenario: Multiple attempts serve one request

- **GIVEN** a chain attempt returns HTTP 429 on the primary profile and succeeds on a secondary profile
- **WHEN** events are observed
- **THEN** the feed identifies one logical request and both ordered upstream attempts with their status and profile positions
- **AND** the request's terminal outcome names the served model without exposing a profile name

#### Scenario: Virtual alias resolves to a concrete model

- **GIVEN** a request selects a chain, Smart Router, or AI Decide alias
- **WHEN** an upstream attempt is made
- **THEN** the event retains the alias as `requestedModel`
- **AND** reports the resolved concrete endpoint as `actualModel`

#### Scenario: Fallback member serves a request

- **GIVEN** all profiles are cooling for the preferred member
- **WHEN** a lower member is tried
- **THEN** the feed emits a chain-movement event identifying the configured virtual model, original and selected member positions, and reason

#### Scenario: Streaming response is returned

- **WHEN** the gateway returns response headers with a streaming body
- **THEN** `request.completed` records gateway dispatch completion without buffering or consuming that body
- **AND** it does not claim that the final stream chunk was observed

#### Scenario: Request fails before response headers

- **WHEN** validation, routing, upstream dispatch, or cancellation fails before response headers are returned
- **THEN** the feed emits one privacy-safe completion with an error or aborted outcome and a classified HTTP status

#### Scenario: Late subscriber receives current counters

- **WHEN** a subscriber connects after the gateway has handled requests
- **THEN** it receives a memory-only snapshot of counters since this process started, including request and attempt counts by safe model label and status
- **AND** subsequent events allow it to continue aggregating without disk replay

### Requirement: Events distinguish requested and actual models

Request, attempt, and completion events SHALL distinguish the privacy-safe
requested model or virtual alias from the resolved concrete actual model. A
request selected by model class or automatic policy SHALL omit a requested
model rather than fabricate one. A recognized public model or virtual alias
SHALL preserve the client's supplied namespace and spelling even when routing
normalizes it internally.

#### Scenario: Direct alias resolves to a concrete model

- **WHEN** a client requests a safe public model alias
- **THEN** attempt and completion events retain it as `requestedModel`
- **AND** report the resolved endpoint as `actualModel`

#### Scenario: Namespaced chain alias is normalized for matching

- **GIVEN** the client supplies `databricks/gpt-sol`
- **WHEN** the gateway matches the canonical chain id `gpt-sol`
- **THEN** events retain `requestedModel: "databricks/gpt-sol"`
- **AND** report each concrete attempted member separately as `actualModel`

#### Scenario: No model identifier was requested

- **WHEN** model class, configured policy, or automatic selection chooses a target without a client model identifier
- **THEN** the lifecycle reports its `selectionSource`
- **AND** omits `requestedModel` when no truthful safe identifier exists

### Requirement: Event contracts have one browser-safe owner

The canonical event schema and its inferred discriminated-union type SHALL be
owned and publicly exported by `@dbx-tools/shared-model-gateway` for direct
Node and browser subscriber imports. Runtime publishers and listeners SHALL use
that owned type rather than defining a parallel event contract.

#### Scenario: Consumer imports the event contract

- **WHEN** a Node or browser subscriber imports the package root
- **THEN** it can import `ModelGatewayEventSchema` and `ModelGatewayEvent`
- **AND** published payloads validate against that schema

### Requirement: Rate-limit events report only observed transitions

The feed SHALL publish an activation when the profile-fallback owner observes
HTTP 429 and SHALL include the effective cooldown and its timing source. It
SHALL publish recovery only after a non-429 probe is observed for an identity
that previously had a cooldown. It SHALL NOT infer quota capacity, remaining
requests, or recovery from silent wall-clock expiry.

#### Scenario: Upstream hint activates a cooldown

- **WHEN** an attempt returns HTTP 429 with an accepted header or body hint
- **THEN** `rate-limit.activated` identifies the requested and actual model, profile index, effective interval, and hint source

#### Scenario: Expired cooldown is successfully probed

- **GIVEN** a model/profile identity previously entered cooldown
- **WHEN** a later probe returns a non-429 response
- **THEN** `rate-limit.recovered` records that observed status
- **AND** no recovery event is emitted merely because time passed

### Requirement: Publishing is bounded and does not change inference outcomes

Event delivery SHALL be best-effort and non-blocking for inference. A slow, disconnected, or throwing subscriber SHALL NOT delay a model response, trigger another paid attempt, or retain an unbounded queue. The gateway SHALL release subscriptions on disconnect or shutdown; restarting the process SHALL reset the in-memory snapshot.

#### Scenario: Slow subscriber

- **GIVEN** an SSE subscriber cannot consume events at the producer's rate
- **WHEN** the configured per-subscriber buffer fills
- **THEN** the gateway drops or disconnects that subscriber with an observable gap indication
- **AND** inference continues without waiting for it

#### Scenario: In-process handler fails

- **WHEN** an event subscriber throws an exception
- **THEN** the failure is isolated from the model request and no model attempt is replayed

#### Scenario: Client aborts

- **WHEN** an SSE client disconnects or the gateway shuts down
- **THEN** its subscription and queued events are released

### Requirement: Publisher work is separate from consumer work

The publisher SHALL NOT invoke subscriber callbacks inline with inference,
await callback promises or SSE network drain, serialize SSE payloads without a
subscriber, or own consumer filtering or persistence. Disabled operation SHALL
avoid event-envelope and dispatch work. Enabled operation without subscribers
MAY retain only bounded process-local counters required for the next snapshot.
The implementation SHALL NOT maintain event history, replay storage, polling,
or background heartbeats.

#### Scenario: No active subscribers

- **GIVEN** events are disabled or no subscriber is active
- **WHEN** inference emits an observation
- **THEN** the request path performs no subscriber scheduling, serialization, filtering, storage, or external I/O
- **AND** an enabled publisher may update only its bounded snapshot counters

#### Scenario: Subscriber callback runs

- **WHEN** an in-process subscriber receives an event
- **THEN** it runs from a later event-loop turn and its returned promise is not awaited by inference
- **AND** the contract documents that a synchronous callback can still block the shared JavaScript event loop during that later turn

#### Scenario: Subscriber promise remains pending

- **GIVEN** an in-process subscriber returns a promise
- **WHEN** more events are published before that promise settles
- **THEN** the publisher retains at most one in-flight callback and the bounded queue for that subscriber
- **AND** inference does not wait for the promise

### Requirement: Operational logs remain available

Enabling the event feed SHALL NOT suppress existing error and rate-limit warnings. Model-chain transitions SHALL produce a concise warning or informational log entry without prompt text; routine per-attempt telemetry MAY remain exclusive to the feed.

#### Scenario: Upstream rate limit followed by model movement

- **WHEN** a 429 exhausts a member and a chain moves to the next member
- **THEN** the gateway logs the rate-limit warning and the model movement
- **AND** the event feed includes more detailed attempt and cooldown transitions when enabled
