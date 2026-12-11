---
id: doc-269
title: Specification - presentation-integration
type: specification
created_date: '2026-12-11T22:46:19Z'
updated_date: '2026-12-11T22:48:40Z'
---
# presentation-integration Specification

## Purpose

Embed a native or independently managed presentation service without duplicating
its runtime installation, storage, editor, renderer, HTTP actions, or MCP protocol.

## Requirements

### Requirement: The external service owns presentation behavior and storage

The system SHALL treat the configured presentation service as the owner of
documents, PostgreSQL persistence, editing, viewing, rendering, exports, HTTP
actions, and MCP behavior. Managed installation and process lifecycle SHALL belong
to `@dbx-tools/slides`. The AppKit plugin SHALL NOT implement an installer, seed or
copy decks, persist presentation records, rebuild an action catalog, or implement
presentation mutations.

#### Scenario: Configure a PostgreSQL-backed service

- **WHEN** an AppKit host configures a presentation service that stores decks in PostgreSQL
- **THEN** dbx-tools uses that service through its public HTTP and iframe boundaries
- **AND** no presentation content is written to a dbx-tools filesystem or database

### Requirement: Browser presentation surfaces use native iframes

The system SHALL render the configured native editor in an iframe on wider
screens. At viewport widths of 767 pixels or less, it SHALL render only the
configured native viewer. dbx-tools SHALL NOT recreate editor, viewer, export,
or presentation-document controls around the iframe.

#### Scenario: Open a deck on desktop

- **WHEN** a user selects a deck on a viewport wider than 767 pixels
- **THEN** the host opens that deck in the external editor iframe

#### Scenario: Open a deck on mobile

- **WHEN** a user selects a deck on a viewport 767 pixels wide or narrower
- **THEN** the host opens that deck in the external viewer iframe
- **AND** it does not load the external editor

### Requirement: Deck selection uses the native HTTP action

The system SHALL populate its compact deck selector by forwarding the external
service's native `deck.list` HTTP action. The browser boundary MAY validate and
retain only the fields needed to display and select a deck, but it SHALL NOT
maintain a second catalog or presentation metadata store.

#### Scenario: Refresh the selector

- **WHEN** the browser requests the current deck list
- **THEN** the AppKit plugin forwards the request to the configured native action
- **AND** the selector reflects the returned deck identifiers and titles

### Requirement: MCP uses raw Streamable HTTP passthrough

The raw MCP proxy SHALL forward Streamable HTTP MCP requests and responses to the
configured native endpoint without discovering tools through Mastra,
reconstructing schemas, changing JSON-RPC methods, or maintaining a parallel
tool registry. GET, POST, and DELETE transport requests SHALL preserve protocol
headers, session identifiers, request bodies, response bodies, and streaming
responses.

#### Scenario: Forward a non-tool MCP method

- **WHEN** a client sends a valid MCP request such as `prompts/list`, `resources/read`, or `tools/call`
- **THEN** the configured upstream MCP endpoint receives the same protocol request
- **AND** dbx-tools returns the upstream protocol response without Mastra-specific transformation

### Requirement: Managed runtime lifecycle uses the native owner

Without an independent service URL, the AppKit plugin SHALL lazily call native
`start()` on first use and coalesce concurrent startup. It SHALL route requests
using the returned address and use `SlidesServer.closed` and `close()` for exit
and shutdown. It SHALL permit retry after failed startup or unexpected exit.
It SHALL NOT reserve ports, poll readiness, launch a source checkout, or maintain
a custom binary installer.

#### Scenario: Concurrent cold requests

- **WHEN** editor, deck-list and agent requests first need managed slides
- **THEN** they share one native startup
- **AND** each request uses the address returned by that startup
- **AND** application registration performs no installation or service startup

#### Scenario: Native runtime configuration

- **WHEN** an AppKit host supplies runtime settings
- **THEN** their types derive from native `StartOptions`
- **AND** AppKit supplies listener, mount and database credentials last
- **AND** file storage defaults to `.dbx-tools/slides`
- **AND** Lakebase schema preparation precedes broker authorization and runtime startup
- **AND** broker credentials are never exposed to browsers

#### Scenario: Schema preparation fails

- **WHEN** the dedicated Lakebase schema cannot be prepared
- **THEN** no broker consumer is authorized and no runtime starts
- **AND** the caller receives a sanitized unavailable response
- **AND** a later request can retry without falling back to another schema or identity

#### Scenario: Shutdown during startup

- **WHEN** application shutdown begins before native startup finishes
- **THEN** the plugin cancels startup and revokes its credential consumer
- **AND** it closes any returned native handle exactly once

### Requirement: Independently managed services retain external ownership

The AppKit plugin SHALL accept an already managed service URL and optional MCP
URL. In external mode it SHALL NOT start, install, stop, or supervise a replacement
service.

#### Scenario: The service is unavailable

- **WHEN** the configured external service cannot be reached
- **THEN** the proxy returns an explicit upstream-unavailable response
- **AND** it does not install or start a replacement service

### Requirement: Agents discover native tools and skills through shared MCP registration

The slides provider SHALL use shared `registerMCP` and Mastra's native
application/user-scoped client lifecycle. Shared registration SHALL expose
read-only `mcp_list_skills` and `mcp_read_skill` via public `skills.list()`,
`skills.get()` and `skills.read()` APIs for the standard MCP Skills extension.
Listing SHALL return provider-qualified metadata. Reads SHALL retrieve the
current manifest and only the selected file.

#### Scenario: Lazy trusted remote access

- **WHEN** the host registers agents, starts the application or checks ordinary tool readiness
- **THEN** no skill listing or content read occurs
- **WHEN** the agent requests a skill file
- **THEN** trusted request context selects the user
- **AND** model inputs select only an enabled provider, never a URL or user identity
- **AND** reads do not materialize skills, execute scripts or merge with workspace catalogs
- **AND** no service-specific compatibility fallback is used

#### Scenario: Progressive skill loading

- **WHEN** an agent explicitly lists native skills
- **THEN** it receives provider names, skill names, descriptions and entrypoint URIs
- **AND** no skill body is read until an explicit entrypoint or reference read
- **AND** deferred and durable execution preserve this boundary

#### Scenario: Unsupported or partially unavailable providers

- **WHEN** a configured provider does not support skills
- **THEN** it contributes no skills and an explicit read fails
- **WHEN** native discovery omits a failed provider
- **THEN** listing reports that provider and marks its coverage incomplete

#### Scenario: Native resource verification

- **WHEN** native verification rejects a resource
- **THEN** the read fails without returning unchecked content
- **WHEN** the native extension returns a dynamic resource
- **THEN** the result preserves `verified: false`
- **AND** text resources remain text and binary resources use base64
