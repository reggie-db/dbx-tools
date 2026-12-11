---
id: doc-232
title: >-
  2026-12-11-support-request-scoped-mastra-tools -
  specs/request-scoped-agent-tools/spec
type: specification
created_date: '2026-12-11T22:45:52Z'
updated_date: '2026-12-11T22:59:04Z'
---
> Imported supporting material for [TASK-21](../../../../../../tasks/task-21%20-%202026-12-11-support-request-scoped-mastra-tools.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Allows plugin-aware Mastra agent definitions to resolve tools from the current request context without replacing existing static AppKit toolkit behavior.

## ADDED Requirements

### Requirement: Plugin-aware definitions support native dynamic tools
The system SHALL allow the one-time plugin-aware tools callback to return either a static tool record or a request-time tool resolver compatible with the agent runtime's native dynamic-tools contract.

#### Scenario: Static setup remains unchanged
- **WHEN** the plugin-aware callback returns a static tool record
- **THEN** the callback runs during setup and the agent exposes the same tools on every request

#### Scenario: Dynamic setup result resolves per request
- **WHEN** the plugin-aware callback returns a request-time resolver
- **THEN** setup invokes the plugin-aware callback once
- **AND** the agent runtime invokes the returned resolver with the active request context when resolving tools

### Requirement: Request-resolved tools remain isolated
The system SHALL compose request-resolved tools without mutating the shared agent or retaining one request's resolved tool record for another request.

#### Scenario: Concurrent requests expose different tools
- **WHEN** concurrent requests resolve different tool records on the same agent
- **THEN** each request sees only its own resolved tools plus the agent's applicable static tools

### Requirement: Native tool integrations receive resolved tools
The system SHALL make the current request's resolved tools available to native tool search, approval handling, and Code Mode while preserving existing static-tool behavior.

#### Scenario: Code Mode uses current request tools
- **WHEN** Code Mode is enabled and the dynamic resolver returns a request-specific tool
- **THEN** Code Mode is built from that request's resolved tool record

#### Scenario: Static-only agent
- **WHEN** an agent declares only static tools
- **THEN** its registration and execution behavior remains unchanged
