---
id: doc-199
title: >-
  2026-12-07-add-graphiti-projection-lifecycle-and-budget-contracts -
  specs/graphiti-model-request-accounting/spec
type: specification
created_date: '2026-12-11T22:45:28Z'
updated_date: '2026-12-11T22:58:55Z'
---
> Imported supporting material for [TASK-16](../../../../../../tasks/task-16%20-%202026-12-07-add-graphiti-projection-lifecycle-and-budget-contracts.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Give Python Graphiti consumers a reliable in-process boundary to admit, attribute, settle, and drain every paid model request attempt made by extraction, embedding, or model-backed reranking.

## ADDED Requirements

### Requirement: Every outbound model request attempt requires admission
When a request accountant is configured, the system SHALL obtain admission before each outbound LLM, embedding, or model-backed reranking request attempt. A denied or failed admission MUST prevent that request from reaching the model transport.

#### Scenario: Extraction request is denied
- **WHEN** the accountant denies an extraction request attempt
- **THEN** no model transport call is made and the Graphiti operation fails with an admission result attributable to that attempt

#### Scenario: No accountant is configured
- **WHEN** a caller starts the runtime without a request accountant
- **THEN** existing Graphiti model request behavior remains available without a synthetic admission callback

### Requirement: Admission describes the request without exposing prompt content
The admission input SHALL identify the request kind, selected model or route, operation correlation, attempt number, and known size bounds such as embedding item count or maximum output tokens. It MUST NOT require prompt text, source documents, credentials, or embedding input values to enforce admission.

#### Scenario: Batch embedding is admitted
- **WHEN** Graphiti prepares one outbound embedding request containing multiple inputs
- **THEN** admission identifies one embedding attempt and its item count without copying the input strings into the accounting contract

#### Scenario: Reranker fans out by passage
- **WHEN** a model-backed reranker creates one outbound request per passage
- **THEN** each outbound passage request receives a distinct admission identity correlated to the parent rerank operation

### Requirement: Each admitted attempt settles exactly once
The system SHALL settle every admitted request attempt exactly once with a terminal outcome of success, failure, cancellation, or indeterminate completion. Settlement SHALL occur for provider errors, parsing failures after a provider response, caller cancellation, and transport exceptions.

#### Scenario: Provider succeeds but response parsing fails
- **WHEN** the provider returns a response and Graphiti cannot parse the structured result
- **THEN** the admitted attempt settles as a completed provider request with its observed usage and parsing failure outcome

#### Scenario: Transport fails before a response
- **WHEN** an admitted attempt ends with a transport exception and no response metadata
- **THEN** it settles once as failed with usage marked unavailable

### Requirement: Retries and concurrent calls are accounted as separate attempts
Each actual retry or concurrent outbound request SHALL require its own admission and settlement. The system MUST NOT treat multiple provider requests as one attempt merely because they belong to one Graphiti method call.

#### Scenario: Structured extraction retries
- **WHEN** Graphiti retries a structured extraction after an invalid response
- **THEN** the retry is separately admitted and both provider attempts settle independently

#### Scenario: Concurrent reranker requests complete out of order
- **WHEN** multiple admitted reranker requests run concurrently and finish out of order
- **THEN** each settlement is matched to its own admission identity without losing or combining usage

### Requirement: Usage preserves provider uncertainty
Settlement SHALL report provider usage fields when observed and SHALL preserve missing, partial, or unavailable usage as unknown. Missing token counts MUST NOT be converted to zero, and estimated request size MUST remain distinguishable from provider-reported usage.

#### Scenario: Embedding response omits token usage
- **WHEN** an embedding endpoint returns vectors without token usage metadata
- **THEN** settlement records successful completion with usage unknown rather than zero tokens

#### Scenario: Chat response reports partial usage
- **WHEN** a provider reports input tokens but omits output tokens
- **THEN** settlement preserves the input count and marks output usage unknown

### Requirement: Cancellation stops new admission and exposes residual work
After an operation observes cancellation, it MUST stop creating new model requests. Admitted in-flight attempts SHALL settle from the outcome actually observed, and the system SHALL provide an awaitable quiescence boundary that does not report idle while tracked outbound work remains.

#### Scenario: Cancellation during reranker fan-out
- **WHEN** the parent operation is cancelled while some reranker attempts are running and others have not started
- **THEN** no new attempts are admitted, started attempts settle according to observed outcomes, and quiescence waits for tracked residual work to finish or cancel

#### Scenario: Provider completion is indeterminate after cancellation
- **WHEN** local cancellation prevents observing whether an admitted provider request completed
- **THEN** settlement records indeterminate completion with usage unknown instead of claiming the request did not run

### Requirement: Accounting callback failures do not cause hidden repeat spend
An admission callback failure SHALL fail closed before transport. A settlement callback failure SHALL be surfaced distinctly after the provider attempt and MUST NOT automatically repeat that provider request as a recovery mechanism.

#### Scenario: Admission store is unavailable
- **WHEN** admission cannot durably reserve or approve a request
- **THEN** the model request is not sent and the failure is returned to the caller

#### Scenario: Settlement store fails after provider success
- **WHEN** the provider request succeeds but the settlement callback fails
- **THEN** the operation reports an accounting-settlement failure without automatically issuing the same model request again

### Requirement: Model-free graph operations bypass model accounting
Known-graph upserts, lifecycle mutations, receipt recovery, exact-ID reads, and plain-text graph search SHALL NOT request model admission because they do not issue model transport calls.

#### Scenario: Replace a known projection with an accountant configured
- **WHEN** a caller performs a model-free authoritative replacement while the runtime has a request accountant
- **THEN** no admission or settlement callback is invoked

### Requirement: Behavioral accounting remains an in-process Python contract
The request accountant SHALL be injectable into the Python Graphiti runtime as a behavioral contract. Callbacks, permits, cancellation handles, and settlement observations MUST NOT be serialized through shared static Graphiti options or generated cross-runtime bindings.

#### Scenario: Node launches the Python Graphiti service
- **WHEN** Node supplies the existing serialized Graphiti options to start the Python runtime
- **THEN** authentication and model routing continue to work without a mirrored TypeScript callback contract or serialized callback state
