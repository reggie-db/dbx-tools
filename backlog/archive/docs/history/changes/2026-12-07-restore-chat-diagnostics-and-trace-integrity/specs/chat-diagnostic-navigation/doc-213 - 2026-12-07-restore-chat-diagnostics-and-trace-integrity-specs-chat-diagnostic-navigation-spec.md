---
id: doc-213
title: >-
  2026-12-07-restore-chat-diagnostics-and-trace-integrity -
  specs/chat-diagnostic-navigation/spec
type: specification
created_date: '2026-12-11T22:45:38Z'
updated_date: '2026-12-11T22:58:59Z'
---
> Imported supporting material for [TASK-18](../../../../../../tasks/task-18%20-%202026-12-07-restore-chat-diagnostics-and-trace-integrity.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Defines how chat diagnostic actions select an authorized, conversation-specific destination without changing the behavior or availability of the chat itself.

## ADDED Requirements

### Requirement: Conversation owner determines the diagnostic destination
The system SHALL route a diagnostic action to the system that owns the visible conversation rather than inferring ownership from tools used during a turn.

#### Scenario: Direct Genie-only conversation
- **GIVEN** the chat client is configured for direct Genie mode and Genie owns the conversation history
- **WHEN** an authorized diagnostic action is rendered for an assistant message
- **THEN** the action opens that conversation in the Genie history explorer
- **AND** the action does not open an MLflow trace

#### Scenario: Mastra conversation that calls Genie
- **GIVEN** Mastra owns the conversation and one turn invokes a Genie tool
- **WHEN** an authorized diagnostic action is rendered for that assistant message
- **THEN** the action opens the message's MLflow trace
- **AND** the action does not open the Genie history explorer

### Requirement: Genie history navigation is manager-gated
The system SHALL expose a direct Genie history link only after confirming that the signed-in user has manager access to the configured Genie space.

#### Scenario: Confirmed Genie manager
- **GIVEN** the signed-in user can be confirmed as a manager of the configured Genie space
- **WHEN** a direct Genie assistant message has a conversation identifier
- **THEN** the message offers an action to open that exact Genie conversation

#### Scenario: Non-manager viewer
- **GIVEN** the signed-in user is not a manager of the configured Genie space
- **WHEN** direct Genie chat is rendered
- **THEN** no Genie history action is shown
- **AND** the user's normal chat and conversation-history access remains unchanged

#### Scenario: Manager access cannot be determined
- **GIVEN** the manager capability check is unsupported, denied, interrupted, or fails
- **WHEN** direct Genie chat is rendered
- **THEN** no Genie history action is shown
- **AND** no permission error blocks or replaces the chat experience

### Requirement: Diagnostic links address the exact completed item
The system SHALL build each diagnostic link from the identity of the completed message or conversation that owns the rendered action.

#### Scenario: Live direct Genie turn
- **GIVEN** a direct Genie stream announces its conversation identifier
- **WHEN** the assistant message completes and the viewer is an authorized manager
- **THEN** its diagnostic action targets the announced Genie conversation

#### Scenario: Reloaded direct Genie history
- **GIVEN** a manager reloads an existing direct Genie conversation
- **WHEN** historical assistant messages are rendered
- **THEN** their diagnostic actions target the reloaded conversation in the Genie history explorer

#### Scenario: Live Mastra turn
- **GIVEN** a Mastra assistant message captures a valid MLflow trace identifier
- **WHEN** its diagnostic action is rendered for an authorized experiment viewer
- **THEN** the action targets that trace rather than only the enclosing experiment

#### Scenario: Reloaded Mastra history
- **GIVEN** a completed Mastra assistant message is loaded from persisted history with its trace identity
- **WHEN** its diagnostic action is rendered for an authorized experiment viewer
- **THEN** the action targets the same MLflow trace as the completed live message

### Requirement: Missing diagnostic authority degrades to no action
The system SHALL omit a diagnostic action when its required authorization, workspace host, space identity, conversation identity, experiment identity, or trace identity is unavailable.

#### Scenario: Chat remains usable without a diagnostic destination
- **GIVEN** one or more values required to construct an authorized diagnostic link are unavailable
- **WHEN** the conversation is loaded or a new turn runs
- **THEN** the diagnostic action is absent
- **AND** message streaming, history, feedback, export, cancellation, and visualization behavior continue normally

### Requirement: Diagnostic discovery is outside the turn critical path
The system SHALL resolve and cache diagnostic authorization independently from message generation and stream completion.

#### Scenario: Slow manager capability check
- **GIVEN** the Genie manager capability check is slow
- **WHEN** the user starts or continues a direct Genie conversation
- **THEN** the turn begins and streams without waiting for the capability check
- **AND** the action may appear only after authorization resolves

#### Scenario: Slow MLflow experiment lookup
- **GIVEN** the MLflow experiment permission lookup is slow
- **WHEN** the user starts or continues a Mastra conversation
- **THEN** the turn begins and streams without waiting for the lookup
- **AND** the action may appear only after authorization resolves
