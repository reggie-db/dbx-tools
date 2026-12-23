---
id: doc-118
title: add-rate-limit-model-chains - specs/rate-limit-model-chains/spec
type: specification
created_date: '2026-12-11T22:44:29Z'
updated_date: '2026-12-23T18:08:40Z'
---
> Imported supporting material for [TASK-2](../../../../../../../archive/tasks/task-2%20-%20Add-rate-limit-model-chains.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Defines named virtual chat models that preserve a preferred model and configured workspace profile order while recovering from upstream rate limits through an explicit sequence of fallback models.

## ADDED Requirements

### Requirement: Named model chains have validated ordered configuration

The gateway SHALL accept repeatable `--rate-limit-fallback-model <name>:<model>,<model>[,...]` declarations and expose each configured name as a distinct virtual chat model. It SHALL resolve each member through the existing fuzzy model selection policy against the active principal's accessible models and SHALL never silently substitute an unresolved or ambiguous member.

#### Scenario: Two named chains

- **WHEN** the gateway receives `--rate-limit-fallback-model code:gpt-6.1,gpt6,gpt5.6` and `--rate-limit-fallback-model quick:gpt6,gpt5.6`
- **THEN** clients can request the virtual models `code` and `quick` independently
- **AND** their member order remains as configured

#### Scenario: Invalid declaration or inaccessible member

- **WHEN** a declaration has an empty or duplicate name, fewer than two distinct members, or a name colliding with a concrete or built-in virtual model, or a member cannot be resolved uniquely for the active principal
- **THEN** the gateway reports a configuration or model-resolution error identifying the declaration and does not route that virtual model to an unrelated model

### Requirement: Virtual discovery states a conservative client contract

The gateway SHALL include valid configured chains in OpenAI and Codex chat model discovery for the active principal. The advertised capabilities and input limits SHALL NOT exceed what every eligible member can preserve; the advertised reasoning choices MAY reflect the primary model because the gateway adapts efforts at fallback time.

#### Scenario: Discover chain in either catalogue

- **GIVEN** the chain's members resolve to accessible chat models
- **WHEN** a client lists OpenAI or Codex models
- **THEN** the chain name is selectable from that catalogue with conservative capabilities and limits

#### Scenario: Humanized chain identity

- **GIVEN** a configured chain named `gpt-code`
- **WHEN** a client lists OpenAI models
- **THEN** its id is `gpt-code` and its display name is `GPT Code`
- **AND WHEN** a client lists Codex models
- **THEN** its slug is `databricks/gpt-code` and its display name is `Databricks GPT Code`

#### Scenario: Non-chat request

- **WHEN** an embeddings request selects a chain name
- **THEN** the gateway rejects it as a chat-only virtual model without invoking an embedding endpoint

### Requirement: Profile order precedes model fallback

For an exact chain selection, the gateway SHALL attempt the first member on the primary profile, then eligible fallback profiles in order. It SHALL move to the next member, beginning again with the primary profile, only when the current member's eligible profiles return HTTP 429 or remain in cooldown. Non-429 upstream failures SHALL NOT trigger a different model.

#### Scenario: Primary profile is limited

- **GIVEN** the primary profile returns HTTP 429 for the first member and a fallback profile can serve it
- **WHEN** the chain receives an inference request
- **THEN** the response comes from the first member on the fallback profile
- **AND** no lower member is invoked

#### Scenario: Every profile is limited for the first member

- **GIVEN** all eligible profiles return HTTP 429 for the first member
- **WHEN** the chain receives an inference request
- **THEN** the next member is attempted on the primary profile before its fallback profiles

#### Scenario: Non-rate-limit failure

- **GIVEN** an upstream attempt returns HTTP 400, 401, 403, or 5xx after any same-model compatibility retry
- **WHEN** the chain handles the response
- **THEN** it returns that failure without trying a different member

### Requirement: Fallback preserves request semantics

Each member attempt SHALL use the original request intent and resolve routing and supported reasoning effort for that member. The gateway SHALL preserve required protocol features or skip an incompatible member; it SHALL NOT discard required tools, content, or state to make a fallback succeed. An upstream response SHALL retain its concrete served-model identity.

#### Scenario: Extra-high effort drops to supported high

- **GIVEN** a request explicitly asks for `xhigh`, the first member supports it, and the next member supports `low`, `medium`, and `high`
- **WHEN** rate limiting moves the request to the next member
- **THEN** the next member receives `high`
- **AND** the original request remains unchanged for a later attempt on the first member

#### Scenario: Required tools unavailable on one member

- **GIVEN** a request includes required tools and a fallback member cannot preserve them
- **WHEN** that member becomes next in order
- **THEN** it is skipped without an upstream request
- **AND** the next compatible member is considered

#### Scenario: Streaming response has started

- **WHEN** the upstream has begun returning a successful stream and a later stream error occurs
- **THEN** the gateway does not replay or switch models mid-stream

### Requirement: Cooldowns restore preferred capacity without blocking the chain

The gateway SHALL track rate-limit cooldowns per model and workspace identity, honor a valid upstream retry interval ahead of its defaults, and use 60 seconds for an identified workspace tokens-per-minute limit without an interval. A chain request SHALL skip cooling attempts and SHALL NOT wait for a cooldown when a later member is available. Once a cooldown expires, a subsequent request SHALL again prefer the earliest eligible member and profile.

#### Scenario: Preferred member recovers

- **GIVEN** every profile for the first member is cooling and the second member succeeds
- **WHEN** another request arrives before the first member's cooldown expires
- **THEN** it uses an eligible lower member without waiting
- **AND WHEN** a request arrives after the first member's cooldown expires
- **THEN** the gateway retries the first member before the lower members

#### Scenario: Upstream retry interval

- **GIVEN** a profile returns HTTP 429 with a valid `Retry-After` or JSON `retry_after`
- **WHEN** the gateway records the cooldown
- **THEN** it uses the upstream interval, with the header taking precedence

#### Scenario: Concurrent recovery probe

- **GIVEN** a cooldown just expired and several requests select the same chain at once
- **WHEN** the preferred attempt is being retried
- **THEN** at most one request probes that cooled model and workspace identity at that instant
- **AND** other requests can continue through remaining eligible attempts

### Requirement: Exhaustion returns actionable rate-limit information

When all compatible members and profiles are cooling or have returned HTTP 429, the gateway SHALL return HTTP 429 promptly with the earliest known retry interval, without leaking credentials or rerouting to a model outside the chain. Ordinary concrete-model requests SHALL retain their existing profile-fallback behavior.

#### Scenario: Every attempt is rate limited

- **WHEN** the final compatible member's eligible profiles have returned HTTP 429 or remain in cooldown
- **THEN** the gateway returns HTTP 429 with a `Retry-After` value no greater than the earliest eligible recovery time
- **AND** a later request can recover without restarting the gateway

#### Scenario: Client cancellation

- **WHEN** the client aborts during a profile or model attempt
- **THEN** the gateway stops further attempts and does not start the next model

### Requirement: Programmatic rules refine traversal and cooldown policy

The gateway SHALL accept a Zod-validated programmatic
`rateLimitFallbackRules` object without adding equivalent CLI flags. Its
defaults SHALL preserve profile-first model fallback and nonblocking cooldown
skips. Cooldown fields SHALL merge from global, profile, model, and exact
model/profile target scopes in that order, and the final policy SHALL reject
conflicting bounds.

#### Scenario: Scoped cooldown precedence

- **GIVEN** global, profile, resolved-model, and exact-target policies provide overlapping cooldown fields
- **WHEN** the exact model/profile target returns HTTP 429
- **THEN** later scopes override only the fields they provide
- **AND** the last matching exact-target entry has highest precedence

#### Scenario: Upstream hint policy

- **GIVEN** a response contains both `Retry-After` and JSON `retry_after`
- **WHEN** upstream hints are preferred
- **THEN** the header duration is selected and clamped to the resolved bounds
- **AND WHEN** upstream hints are ignored
- **THEN** the resolved local workspace-token or generic duration is selected

#### Scenario: Profile fallback disabled

- **GIVEN** `fallbackProfiles` is false
- **WHEN** the primary profile returns HTTP 429 for a chain member
- **THEN** no later configured profile is attempted for that member

#### Scenario: Model fallback disabled

- **GIVEN** `fallbackModels` is false
- **WHEN** the first member is limited or cooling
- **THEN** no later member is attempted

#### Scenario: Cooling targets are awaited

- **GIVEN** `skipCooling` is false and the eligible target is cooling
- **WHEN** the chain is requested
- **THEN** the gateway waits through the existing abortable cooldown owner before probing it
