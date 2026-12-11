---
id: doc-214
title: >-
  2026-12-07-restore-chat-diagnostics-and-trace-integrity -
  specs/chat-trace-observability/spec
type: specification
created_date: '2026-12-11T22:45:39Z'
updated_date: '2026-12-11T22:58:59Z'
---
> Imported supporting material for [TASK-18](../../../../../../tasks/task-18%20-%202026-12-07-restore-chat-diagnostics-and-trace-integrity.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Defines the durable identity, useful metadata, configuration safety, and latency isolation required for chat traces exported from Databricks Apps.

## ADDED Requirements

### Requirement: Traced turns publish a stable per-turn identity
The system SHALL assign one stable trace identity to each traced chat turn and make that identity available to the client before the response body completes.

#### Scenario: Response headers are preserved
- **GIVEN** a traced Mastra turn runs through an ingress that preserves custom response headers
- **WHEN** the stream response starts
- **THEN** the client can associate the assistant message with the turn's trace identity

#### Scenario: Response headers are stripped
- **GIVEN** a traced Mastra turn runs through an ingress that removes custom response headers
- **WHEN** the stream response starts
- **THEN** the client receives the same trace identity through a validated stream part

#### Scenario: One turn has nested model and tool spans
- **GIVEN** a chat turn invokes models, tools, Genie, or workflows
- **WHEN** its spans are exported
- **THEN** the diagnostic trace identity addresses the root that owns those descendant spans

### Requirement: Completed message history retains trace identity
The system SHALL retain a completed Mastra assistant message's trace identity in persisted history without rendering it as answer content or accepting a browser-supplied replacement.

#### Scenario: Reload a traced conversation
- **GIVEN** a Mastra assistant message completed with a valid trace identity and was persisted
- **WHEN** the conversation is loaded in a new browser session
- **THEN** the message recovers the same trace identity
- **AND** its authorized per-trace action and feedback destination can be restored

#### Scenario: Legacy history has no trace identity
- **GIVEN** an older persisted assistant message has no trace identity
- **WHEN** the conversation is loaded
- **THEN** the message renders normally without a trace action or MLflow feedback controls

#### Scenario: Untrusted request supplies trace metadata
- **GIVEN** a browser request contains a forged trace identifier or trace metadata
- **WHEN** a chat turn is executed or persisted
- **THEN** the server ignores the untrusted identity and uses only the server-created turn trace

### Requirement: MLflow trace information is useful when promotion is configured
The system SHALL promote bounded request, response, timing, session, user, model, Genie-use, authentication-mode, status, and configured trace-tag information from the exported turn without exposing credentials or unrestricted payloads.

#### Scenario: Mastra turn completes successfully
- **GIVEN** a valid MLflow experiment and Unity Catalog trace destination are configured
- **WHEN** a Mastra turn completes and its root span is exported
- **THEN** the promoted trace contains bounded request and response previews, execution timing, session and user attribution, selected model, authentication mode, status, and applicable trace tags

#### Scenario: Turn uses Genie
- **GIVEN** a Mastra-owned turn invokes Genie
- **WHEN** trace information is promoted
- **THEN** the trace is tagged as Genie-using while remaining a Mastra-owned diagnostic trace

#### Scenario: Sensitive values are present in runtime context
- **GIVEN** request context or integration failures contain tokens, credentials, connection details, or unrestricted payloads
- **WHEN** spans, logs, promotion requests, or errors are produced
- **THEN** those sensitive values are not written to trace previews, tags, logs, or client-visible errors

### Requirement: Trace destination configuration is validated
The system SHALL reject or disable trace promotion when the configured Unity Catalog trace destination is not a fully qualified `catalog.schema.prefix` value and SHALL provide one actionable diagnostic.

#### Scenario: Fully qualified trace destination
- **GIVEN** the configured trace destination contains non-empty catalog, schema, and prefix segments
- **WHEN** chat telemetry initializes
- **THEN** trace promotion is enabled for that destination

#### Scenario: Bare table prefix
- **GIVEN** the configured trace destination contains only a table prefix
- **WHEN** chat telemetry initializes
- **THEN** raw OpenTelemetry export may continue
- **AND** trace promotion is disabled with a diagnostic that identifies the required `catalog.schema.prefix` form

#### Scenario: Promotion is not configured
- **GIVEN** no MLflow trace-promotion destination is configured
- **WHEN** chat starts
- **THEN** chat and any independently configured OpenTelemetry export remain available

### Requirement: Telemetry never delays visible chat completion
The system SHALL keep authorization discovery, trace promotion, export flushing, and diagnostic-link construction outside the synchronous response critical path.

#### Scenario: Promotion API is slow or unavailable
- **GIVEN** the MLflow trace-information API is slow, unavailable, or rate limited
- **WHEN** the assistant finishes generating its response
- **THEN** the visible answer and terminal stream event are delivered without waiting for promotion
- **AND** promotion failure is handled asynchronously with bounded diagnostics

#### Scenario: Exporter flush is slow
- **GIVEN** the configured OpenTelemetry exporter is slow to flush
- **WHEN** a chat turn reaches its terminal response
- **THEN** the HTTP stream closes without a per-turn force flush or exporter shutdown

#### Scenario: Consecutive turns reuse initialized telemetry
- **GIVEN** telemetry was initialized for the process and one chat turn completed
- **WHEN** the same conversation sends a second turn
- **THEN** the second turn does not repeat process-level telemetry setup or permission discovery on its generation path

### Requirement: Trace changes include topology and latency evidence
The system SHALL verify trace completeness and response-path isolation with structural tests and a multi-turn runtime probe before release.

#### Scenario: Focused automated verification
- **WHEN** trace topology or message persistence changes
- **THEN** automated tests cover trace identity propagation, root and descendant relationships, history recovery, promotion fields, invalid configuration, failure isolation, and unauthorized input

#### Scenario: Cold and warm runtime verification
- **WHEN** a release candidate changes chat telemetry or diagnostic navigation
- **THEN** a runtime probe records at least two turns on one conversation, including first visible output, visible completion, terminal delivery, span waterfall, and untraced gaps
- **AND** the change is not released if diagnostics introduce a blocking post-generation gap or a material regression from the recorded baseline
