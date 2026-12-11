---
id: doc-190
title: 2026-12-07-add-embedded-presentations - specs/mastra-mcp-apps/spec
type: specification
created_date: '2026-12-11T22:45:22Z'
updated_date: '2026-12-11T22:58:53Z'
---
> Imported supporting material for [TASK-15](../../../../../../tasks/task-15%20-%202026-12-07-add-embedded-presentations.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Spec Delta

## Purpose

Allow Mastra tools to attach standard interactive MCP Apps that render safely inside dbx-tools browser conversations while retaining native tool execution and a useful non-UI result.

## ADDED Requirements

### Requirement: Register tools and UI resources through native MCP Apps

The system SHALL expose opted-in interactive tools and their UI resources through the native MCP Apps protocol within the host's Mastra integration. Tool metadata SHALL identify the matching UI resource, and discovery and resource reads SHALL work without a separate presentation MCP process or a network loopback to the host itself.

#### Scenario: Discover a presentation editor
- **WHEN** an MCP Apps-capable client discovers the registered presentation tools
- **THEN** an editor-opening tool advertises its UI resource through standard metadata
- **AND** the same authenticated MCP service can read that resource and execute its allowed actions

### Requirement: Native-host mode uses the framework streaming MCP client

An explicitly configured native-host mode SHALL connect the upstream Turboslide Streamable HTTP endpoint through Mastra's native MCPClient and native MCP proxy APIs. It SHALL discover the complete native tool catalog without implementing a custom MCP transport, retaining host caller authentication and applying no additional presentation-tool approval gate.

#### Scenario: Plugin starts an owned native sidecar
- **WHEN** the host configures a native Turboslide checkout
- **THEN** the plugin starts the native server on a random available loopback port and connects through its streaming MCP endpoint
- **AND** startup failure and plugin shutdown terminate the owned process tree through the existing core lifecycle API
- **AND** unrelated user-managed native servers remain running

#### Scenario: Streaming tool routing
- **WHEN** a native streaming tool or another progress-producing tool is offered to an agent with Code Mode enabled
- **THEN** producer capability metadata keeps that tool directly callable but unavailable inside Code Mode
- **AND** routing instructions prohibit wrapping a single ordinary tool call in Code Mode

### Requirement: One operation owner serves browser and agent callers

The system SHALL route AppKit, native Mastra, MCP, and browser editing actions to the same validated presentation operations. Adapting a tool SHALL preserve its input/output contract, MCP App metadata, progress, cancellation, approval requirements, and caller context rather than maintaining a second dispatcher or action catalog.

#### Scenario: Native agent tool result opens an app
- **WHEN** an agent calls a registered presentation tool directly rather than through an external MCP connection
- **THEN** its result retains enough validated UI-resource metadata for the browser to open the editor
- **AND** the editor's mutations reach the same operations as subsequent agent calls

### Requirement: Browser hosting is sandboxed and protocol-owned

The system SHALL host interactive MCP resources in an isolated sandbox using the standard host/guest protocol. It SHALL enforce resource allowlists, content security policy, message-source validation, teardown, and bounded sizing. Guest content SHALL NOT receive host credentials, ambient storage, arbitrary authenticated fetch, or unrestricted host tool execution.

#### Scenario: Guest attempts an unrelated tool call
- **WHEN** the presentation guest requests a host tool outside its allowed presentation action set
- **THEN** the host denies the call before execution

#### Scenario: Guest attempts credential access
- **WHEN** guest code attempts to inspect parent cookies, credentials, or another frame's state
- **THEN** the sandbox prevents access
- **AND** authorized presentation actions still work through the controlled bridge

### Requirement: MCP exposure preserves host write policy

The portable MCP App server SHALL keep ordinary read-only MCP exposure and approval exclusions unchanged. Presentation mutation exposure SHALL require explicit host configuration and caller authorization; enabling an editor SHALL NOT globally enable unrelated write tools or bypass approval-gated operations. The separately configured native-host mode SHALL use its explicitly selected ungated presentation-tool policy without changing unrelated tool approvals.

#### Scenario: Enable presentation editing only
- **WHEN** the host enables presentation mutation tools for its editor app
- **THEN** authorized edits are available through that configured action set
- **AND** unrelated write tools remain unavailable under the existing MCP defaults

### Requirement: Non-UI clients receive useful results

The system SHALL return validated presentation identifiers, revisions, summaries, findings, and authorized artifact references when the client cannot render MCP Apps. It SHALL NOT require iframe support to generate, inspect, edit, validate, or export a presentation.

#### Scenario: Headless agent generates and exports
- **WHEN** a non-UI MCP client creates a deck and requests PowerPoint export
- **THEN** it receives a presentation reference, progress/status references, and the authorized completed artifact reference
- **AND** no unsupported browser app must open to finish the workflow

### Requirement: Browser conversation history restores interactive results

The system SHALL preserve validated UI resource and presentation references in completed tool results so live and historical conversations can reopen the editor. Reopening SHALL reauthorize and fetch current document state rather than trusting a stale serialized deck or expired URL in the transcript.

#### Scenario: Reload after manual editing
- **WHEN** a completed conversation is reloaded after the presentation has newer accepted edits
- **THEN** its presentation result opens the current authorized document
- **AND** it does not replay the old result as a replacement write

### Requirement: Hosts control layout and accessibility

The system SHALL provide an embedded preview with an accessible path to a larger editor surface in the same application. Browser interactions SHALL support keyboard operation, focus restoration, and narrow layouts without covering host navigation or requiring navigation to an external application.

#### Scenario: Open the editor from a narrow chat
- **WHEN** the conversation pane is too narrow for comfortable slide editing
- **THEN** the user can open the same presentation in a host-owned expanded or dedicated surface
- **AND** closing it restores focus and preserves pending editor state appropriately

### Requirement: UI resource failures do not destroy content

The system SHALL report resource, sandbox, or client-compatibility failures without losing the saved presentation or substituting an unrelated visualization. A host that cannot safely render the resource SHALL show the structured result and supported host-owned actions instead.

#### Scenario: App resource fails to load
- **WHEN** the editor resource cannot be loaded safely
- **THEN** the result still identifies the saved presentation and error
- **AND** non-UI inspect and export operations remain available to an authorized caller
