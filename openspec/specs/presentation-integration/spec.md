# presentation-integration Specification

## Purpose

Embed an independently managed presentation service without duplicating its
storage, editor, renderer, HTTP actions, or MCP protocol in dbx-tools.

## Requirements

### Requirement: The external service owns presentation behavior and storage

The system SHALL treat the configured presentation service as the owner of
documents, PostgreSQL persistence, editing, viewing, rendering, exports, HTTP
actions, and MCP behavior. dbx-tools SHALL NOT install a presentation engine,
seed or copy decks, persist presentation records, rebuild an action catalog, or
implement presentation mutations.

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

The system SHALL forward Streamable HTTP MCP requests and responses to the
configured external endpoint without discovering tools through Mastra,
reconstructing schemas, changing JSON-RPC methods, or maintaining a parallel
tool registry. GET, POST, and DELETE transport requests SHALL preserve protocol
headers, session identifiers, request bodies, response bodies, and streaming
responses.

#### Scenario: Forward a non-tool MCP method

- **WHEN** a client sends a valid MCP request such as `prompts/list`, `resources/read`, or `tools/call`
- **THEN** the configured upstream MCP endpoint receives the same protocol request
- **AND** dbx-tools returns the upstream protocol response without Mastra-specific transformation

### Requirement: The integration does not manage the external process

The AppKit plugin SHALL accept an already managed service URL and optional MCP
URL. It SHALL NOT start, install, stop, or supervise dbx-slides, PostgreSQL, a
browser, or an MCP sidecar.

#### Scenario: The service is unavailable

- **WHEN** the configured external service cannot be reached
- **THEN** the proxy returns an explicit upstream-unavailable response
- **AND** it does not install or start a replacement service
