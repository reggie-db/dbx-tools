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

### Requirement: Events describe requests and every upstream attempt
The feed SHALL expose versioned, validated events sufficient to count gateway requests by model, upstream attempts by model and status, same-model compatibility retries, profile fallback, model-chain movement, cooldown changes, terminal outcomes, and observed usage where available. Missing usage SHALL remain unknown rather than becoming zero.

#### Scenario: Multiple attempts serve one request
- **GIVEN** a chain attempt returns HTTP 429 on the primary profile and succeeds on a secondary profile
- **WHEN** events are observed
- **THEN** the feed identifies one logical request and both ordered upstream attempts with their status and profile positions
- **AND** the request's terminal outcome names the served model without exposing a profile name

#### Scenario: Fallback member serves a request
- **GIVEN** all profiles are cooling for the preferred member
- **WHEN** a lower member is tried
- **THEN** the feed emits a chain-movement event identifying the configured virtual model, original and selected member positions, and reason

#### Scenario: Late subscriber receives current counters
- **WHEN** a subscriber connects after the gateway has handled requests
- **THEN** it receives a memory-only snapshot of counters since this process started, including request and attempt counts by safe model label and status
- **AND** subsequent events allow it to continue aggregating without disk replay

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

### Requirement: Operational logs remain available
Enabling the event feed SHALL NOT suppress existing error and rate-limit warnings. Model-chain transitions SHALL produce a concise warning or informational log entry without prompt text; routine per-attempt telemetry MAY remain exclusive to the feed.

#### Scenario: Upstream rate limit followed by model movement
- **WHEN** a 429 exhausts a member and a chain moves to the next member
- **THEN** the gateway logs the rate-limit warning and the model movement
- **AND** the event feed includes more detailed attempt and cooldown transitions when enabled
