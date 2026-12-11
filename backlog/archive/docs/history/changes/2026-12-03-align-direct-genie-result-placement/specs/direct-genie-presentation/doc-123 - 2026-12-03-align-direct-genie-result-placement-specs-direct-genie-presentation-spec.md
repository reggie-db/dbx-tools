---
id: doc-123
title: >-
  2026-12-03-align-direct-genie-result-placement -
  specs/direct-genie-presentation/spec
type: specification
created_date: '2026-12-11T22:44:32Z'
updated_date: '2026-12-11T22:58:33Z'
---
> Imported supporting material for [TASK-6](../../../../../../tasks/task-6%20-%202026-12-03-align-direct-genie-result-placement.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Defines how direct Genie chat turns Agent Mode output into a visible answer while preserving Genie's intended narrative and visualization placement.

## ADDED Requirements

### Requirement: Final answer follows explicit Agent Mode output
The system SHALL build the visible direct Genie answer from final narrative output parts in their original order and SHALL insert a native visualization only where an output part explicitly references that visualization.

#### Scenario: Narrative-only answer backed by a query
- **GIVEN** Genie executed a query and returned a statement identifier
- **WHEN** the final output contains narrative text but no explicit result or visualization placement
- **THEN** the visible answer contains the narrative text without an appended table, query description, or visualization

#### Scenario: Explicit visualization between narrative sections
- **GIVEN** a query and visualization attachment can be resolved to a statement
- **WHEN** final output parts place the visualization between two narrative parts
- **THEN** the visible answer preserves the narrative order and renders the visualization at that position

#### Scenario: Narrative contains an authored Markdown table
- **WHEN** the final narrative output itself contains a Markdown table without query-output metadata
- **THEN** the visible answer preserves that authored Markdown content

### Requirement: Query artifacts are not promoted into answer content
The system SHALL treat query attachments, statement identifiers, query descriptions, and query-output artifacts as execution details unless final output explicitly places visible content derived from them.

#### Scenario: Multiple unplaced query results
- **GIVEN** Genie executed multiple queries for one answer
- **WHEN** none of their results or visualizations is explicitly placed in final output
- **THEN** no table, visualization, or query description is appended to the visible answer
- **AND** the existing activity presentation retains the query execution details

#### Scenario: Query-output Markdown artifact accompanies a summary
- **GIVEN** Agent Mode returns a query-output text artifact identified by statement metadata and a separate final narrative summary
- **WHEN** the answer is composed
- **THEN** the query-output artifact is not duplicated in the answer body
- **AND** the final narrative summary remains visible

### Requirement: Invalid placement does not create fallback content
The system SHALL omit an explicit visualization placement that cannot be resolved and SHALL NOT replace it with an automatically appended table or visualization.

#### Scenario: Visualization reference cannot be resolved
- **GIVEN** final output references a visualization whose query or statement cannot be resolved
- **WHEN** the answer is composed
- **THEN** surrounding narrative remains in its original order
- **AND** no fallback table or visualization is appended

### Requirement: Streamed and historical answers use the same composition
The system SHALL apply the same direct Genie presentation rules to a completed live turn and to the same turn when loaded from conversation history.

#### Scenario: Reload a narrative-only query answer
- **GIVEN** a completed direct Genie turn executed a query but did not place its result in final output
- **WHEN** the conversation is reloaded from history
- **THEN** the reloaded answer matches the completed live answer and does not gain an appended table

#### Scenario: Reload an explicitly visualized answer
- **GIVEN** a completed direct Genie turn explicitly placed a native visualization
- **WHEN** the conversation is reloaded from history
- **THEN** the reloaded answer preserves the same narrative and visualization order

### Requirement: Failed empty turns retain an error fallback
The system SHALL show Genie's classified error text when a terminal failed message has no visible final output.

#### Scenario: Failed message without narrative
- **GIVEN** a terminal Genie message failed and contains no visible narrative output
- **WHEN** the answer is composed
- **THEN** the visible answer contains the Genie error text
