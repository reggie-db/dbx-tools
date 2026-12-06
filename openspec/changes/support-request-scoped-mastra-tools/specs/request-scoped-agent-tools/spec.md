# Spec Delta

## Purpose

Allows agents to discover authenticated tools for one caller and one turn while keeping shared agent registration independent of caller permissions.

## ADDED Requirements

### Requirement: Authenticated discovery happens only within a turn
The system SHALL invoke permission-sensitive tool discovery only after establishing a trusted authenticated caller for the current turn. Missing caller identity SHALL disable those tools without service-principal fallback.

#### Scenario: Startup without a request
- **WHEN** an agent with a request-scoped tool resolver is registered
- **THEN** registration does not invoke that resolver or discover its remote catalog

#### Scenario: Authenticated turn
- **WHEN** a trusted caller starts a turn
- **THEN** the resolver receives that turn's trusted context and cancellation signal

#### Scenario: Spoofed or absent caller
- **WHEN** a turn has only client-submitted identity fields or no authenticated caller
- **THEN** authenticated discovery is not performed and its unavailability is reported without credentials

### Requirement: Resolved tools are isolated by turn
The system SHALL expose resolved authenticated tools only to their originating turn. It SHALL NOT share permission-sensitive catalogs, sessions, credentials, or mutable tool registrations across turns.

#### Scenario: Concurrent callers with different permissions
- **WHEN** two callers with different visible tools run turns concurrently on the same agent
- **THEN** each turn sees and executes only its own authenticated tools
- **AND** neither turn mutates the shared agent tool registry

#### Scenario: Permissions change between turns
- **WHEN** a caller starts a new turn after its permissions change
- **THEN** tools are resolved anew rather than reused from a prior turn's catalog

### Requirement: Turn resources always close
The system SHALL dispose authenticated discovery resources when their turn completes, fails, is cancelled, or disconnects. Partially created resources SHALL also close after discovery failure, without preventing a fresh attempt in a later turn.

#### Scenario: Stream disconnects during discovery
- **WHEN** the client disconnects while remote tools are being discovered
- **THEN** discovery is cancelled and all created request-scoped resources are disposed

#### Scenario: Discovery fails and a later turn retries
- **WHEN** discovery fails after creating a session
- **THEN** the session is closed and no failed catalog is retained for subsequent turns

### Requirement: Execution entrypoints preserve the same boundary
The system SHALL enforce the authenticated discovery boundary on HTTP and programmatic execution paths. Existing statically registered tools SHALL retain their current registration behavior.

#### Scenario: Programmatic invocation lacks caller context
- **WHEN** an internal invocation has no trusted authenticated caller
- **THEN** user-scoped discovery remains unavailable even when static tools can execute

#### Scenario: Static-only agent
- **WHEN** an agent declares only static tools
- **THEN** its registration and execution behavior is unchanged

### Requirement: Discovery errors do not expose credentials
The system SHALL identify unavailable authenticated tools through actionable diagnostics without including bearer tokens, sensitive headers, or remote session secrets.

#### Scenario: Gateway grant missing
- **WHEN** authenticated discovery is denied because a required grant is absent
- **THEN** the diagnostic distinguishes the authorization failure from an empty catalog without exposing credentials
