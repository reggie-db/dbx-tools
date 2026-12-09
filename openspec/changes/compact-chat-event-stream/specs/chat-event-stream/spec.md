# Spec Delta

## Purpose

Defines a compact, ordered assistant activity stream with consistent live and historical behavior, native content formatting, and bounded details for tools, preparation, thinking, and reasoning.

## ADDED Requirements

### Requirement: Events retain their semantic type and order

The system SHALL present supplied activity in one ordered stream, with nested work beneath its owning operation. Native reasoning and explicit thinking SHALL remain distinct. Ordinary assistant progress SHALL NOT be reclassified as reasoning by its wording.

#### Scenario: Mixed assistant activity

- **WHEN** preparation, native reasoning, parallel tool calls, and ordinary progress arrive during a turn
- **THEN** the stream preserves their native first-seen order and stable identity while updating existing rows in place
- **AND** reasoning is not moved to a separate trailing section

#### Scenario: Pre-tool prose

- **WHEN** ordinary assistant text precedes a tool call
- **THEN** it remains a progress update even if it describes analysis
- **AND** it does not acquire a Thinking or Reasoning label

#### Scenario: Activity presentation choices

- **WHEN** a caller selects compact or expanded activity presentation
- **THEN** density and initial disclosure can differ but both retain the same ordered stream
- **AND** there is no separate-thoughts presentation option
- **AND** an obsolete stored separate-thoughts preference falls back to the supported default

### Requirement: Thinking and reasoning share disclosure behavior

The system SHALL use the same disclosure and streaming behavior for Thinking and Reasoning, distinguished by a brain icon and a reasoning list-tree icon. By default active thought content SHALL open while streaming within an already-open parent and collapse when finished or answer text begins, unless a user has explicitly changed that row's disclosure. Child activity SHALL NOT open a closed parent.

#### Scenario: Native reasoning starts and finishes

- **WHEN** a native reasoning part starts streaming under the default disclosure setting within an open parent
- **THEN** its inline row opens and appends text without a separate reasoning section
- **AND** the row collapses when streaming ends or answer text begins

#### Scenario: Parent stays closed

- **WHEN** a thought begins streaming under a closed activity root or nested operation
- **THEN** the parent remains closed through new chunks and completion
- **AND** opening the parent during streaming reveals the active thought expanded

#### Scenario: Explicit thinking event

- **WHEN** an explicitly typed thinking event streams
- **THEN** it uses the same row behavior and content treatment as native reasoning with its own icon and Thinking label

#### Scenario: Manual control during streaming

- **WHEN** the user collapses an active thought row
- **THEN** later chunks do not reopen it
- **AND** a manual expansion remains respected when the event finishes

#### Scenario: Existing disclosure settings

- **WHEN** the caller explicitly selects false, true, or auto for reasoning expansion
- **THEN** false starts closed without automatic opening, true starts open, and auto follows the default live expansion policy
- **AND** manual row and root disclosure actions remain available in every mode

### Requirement: Streamed text retains native formatting and smooth reveal

The system SHALL preserve Markdown content and the existing smooth incremental reveal inside active thought and progress details. It SHALL NOT add a trailing caret or pipe character, restart previously revealed text on each chunk, or reinterpret result tables as thought text.

#### Scenario: Incremental content

- **WHEN** a new text chunk extends an active reasoning or thinking event
- **THEN** the new text appears through the existing incremental Markdown presentation without replaying previous content or adding a caret

#### Scenario: Completed formatted content

- **WHEN** a thought or progress event contains Markdown lists, code, or a table
- **THEN** the content retains the applicable existing formatting instead of being flattened into one paragraph
- **AND** unrelated query result artifacts are not inserted into the thought

### Requirement: Compact controls operate on the stream

The system SHALL provide one accessible expand-all/collapse-all symbol control at the root of the event stream. It SHALL control expandable event rows at every nesting level, respect bounded history loading, and omit row toggles whose details add no information.

#### Scenario: Root control with nested events

- **WHEN** the user expands all and then collapses all
- **THEN** expandable rows, including nested Genie rows, follow that choice
- **AND** independently controlled JSON tree nodes and approval raw-detail controls are not changed
- **AND** the root control has a descriptive accessible name and visible focus state

#### Scenario: Long history

- **WHEN** the user expands all in a long event stream and loads another page
- **THEN** the additional rows follow the root disclosure choice
- **AND** unloaded pages and their heavy payloads are not eagerly mounted

#### Scenario: No additional details

- **WHEN** a completed setup or built-in tool row has only fields that repeat its visible label and status
- **THEN** it has no empty or redundant disclosure

### Requirement: Running indicators identify each active operation

The system SHALL animate each running operation independently, including parallel and nested operations. Recognized event kinds SHALL retain their dedicated icon with an opacity pulse; unknown running events SHALL use a spinner. Pending and terminal events SHALL NOT animate. Reduced-motion preferences SHALL disable the animation.

#### Scenario: Concurrent tools

- **WHEN** a generic tool and a Genie tool run concurrently
- **THEN** the tool and Genie icons each pulse with stable, offset phases and slightly varied durations
- **AND** neither event depends on being the latest event to show activity
- **AND** the restrained pulse remains visible without synchronized flashing

#### Scenario: Reduced motion and completion

- **WHEN** reduced motion is enabled or an operation finishes, fails, or is cancelled
- **THEN** its pulse and spinner animation stop
- **AND** its state remains understandable without motion or color alone

### Requirement: Preparation and model selection have neutral compact presentation

The system SHALL distinguish preparation, skill operations, model selection, ordinary tools, and Genie work through supplied semantic metadata and dedicated icons where available. Setup SHALL use a vendor-neutral icon. Model selection SHALL show the actual selected model without creating duplicate row, description, or footer content.

#### Scenario: Correlated model selection records

- **WHEN** native route metadata and a persisted status describe the same run's model selection
- **THEN** the UI shows one selected-model event using the route's actual model
- **AND** new turns emit the native route without a redundant selection-status event
- **AND** unrelated setup status remains visible

#### Scenario: External setup

- **WHEN** an external system reports a foreground preparation operation
- **THEN** it uses the same compact setup presentation as other preparation sources without Databricks branding
- **AND** failures remain visible

#### Scenario: Selected model

- **WHEN** resolved model metadata is available
- **THEN** the stream can show one compact model-selection event using that metadata
- **AND** it does not invent a model-selection operation or duration from a requested model alone
- **AND** the existing optional model footer retains its independent diagnostics purpose

#### Scenario: Unknown custom tool

- **WHEN** a tool has no recognized semantic adapter
- **THEN** it retains the producer-supplied label or existing generic fallback and the ordinary tool presentation
- **AND** special built-in rules do not run merely because its output contains a count

### Requirement: Elapsed times reflect available lifecycle evidence

The system SHALL show a right-aligned, incrementing elapsed time for running events with a known start and freeze it at termination. Thought completion SHALL read Thought or Reasoned below one second, otherwise Thought for Ns or Reasoned for Ns. Missing or unreliable timing SHALL be omitted rather than fabricated.

#### Scenario: Parallel independent timers

- **WHEN** two operations have different known start times
- **THEN** each displays its own elapsed time and stops independently on completion, error, or cancellation
- **AND** turn completion does not leave a child timer running

#### Scenario: Short thought

- **WHEN** a thinking or reasoning event completes in less than one second
- **THEN** its label is Thought or Reasoned with no duration suffix
- **AND** it never reads Reasoned for less than one second

#### Scenario: Completed thought with duration

- **WHEN** a thinking event completes with a reliable three-second duration
- **THEN** its label reads Thought for 3s
- **AND** a reasoning event with that duration reads Reasoned for 3s

#### Scenario: Missing historical timing or Genie thought timing

- **WHEN** history has no reliable event timing, or a Genie thought has no supplied timing
- **THEN** the event shows no invented timer or duration
- **AND** loading history does not restart the event clock

### Requirement: Payload controls remain minimal and truthful

The system SHALL present an empty object request as Request and an empty object result as Empty response without a table or tab surface. Nonempty structured payloads SHALL retain recursive JSON-in-string formatting with a minimal braces view toggle in the payload header, without a second JSON icon, JSON text label, or an extra arrow beneath it.

#### Scenario: Empty input and completed output

- **WHEN** a completed tool has an input and output that are both empty objects
- **THEN** its details show Request and Empty response as plain compact content
- **AND** no empty table or Input/Output tab bar is rendered

#### Scenario: Pending output

- **WHEN** a running tool has an empty request and no result yet
- **THEN** it does not claim to have an Empty response

#### Scenario: Other empty-looking values

- **WHEN** a payload is null, an empty array, an empty string, or the literal string containing braces
- **THEN** it retains its native value and the existing formatter's interpretation
- **AND** it is not silently discarded as an empty object

#### Scenario: Recursive JSON view

- **WHEN** a nonempty payload includes JSON encoded inside string values and nested JSON inside those values
- **THEN** its structured view retains the existing recursive formatting and bounded preview behavior
- **AND** the header braces control switches views without introducing a duplicate disclosure arrow

### Requirement: Event content retains existing formatter capabilities

The system SHALL preserve the existing SQL, Markdown, recursive JSON, and table formatting capabilities inside event details. The HTML mockup SHALL NOT replace existing formatters or reduce table sorting, column controls, CSV export, numeric/date presentation, source copying, or link safety where those capabilities already apply.

#### Scenario: SQL execution details

- **WHEN** SQL is displayed inside an event
- **THEN** it uses the existing SQL formatting, highlighting, and copy behavior
- **AND** incomplete or unsupported syntax remains inspectable through the existing raw-source fallback

#### Scenario: Tabular result inside an event

- **WHEN** a structured query result is available in event details
- **THEN** it uses the existing interactive result-table presentation and value formatting rather than the mockup's plain table
- **AND** sorting and export continue to use the original values

#### Scenario: Markdown document inside an event

- **WHEN** an event contains Markdown or README-style content
- **THEN** it uses the existing Markdown presentation and safe-link policy
- **AND** a compact presentation does not require a second Markdown parser or renderer

### Requirement: Known Mastra results produce evidence-based labels

The system SHALL support lifecycle-dependent before/after labels for known Mastra tools using their structured native results. Running tools SHALL retain their running label. Unrecognized, invalid, zero-count, failed, and partial-success results SHALL preserve truthful fallback labels and visible diagnostics.

#### Scenario: Positive batch load count

- **WHEN** load_tool completes successfully with a positive safe-integer loadedCount and no unresolved failure
- **THEN** its label becomes Loaded 5 tools for a count of five or Loaded 1 tool for a count of one

#### Scenario: Load count fallback

- **WHEN** load_tool is running or its result has a zero, missing, negative, fractional, string, or otherwise invalid loadedCount
- **THEN** its label remains Load Tool
- **AND** single-tool and already-loaded results do not acquire an invented count

#### Scenario: Load error or partial result

- **WHEN** a known tool returns an error or reports unresolved entries alongside a loaded count
- **THEN** the error or warning remains visible
- **AND** a success-only count label does not conceal the incomplete operation

#### Scenario: Search and auto-load differ

- **WHEN** search_tools completes with a structured results list
- **THEN** a search-only result uses Found N tools or No tools found
- **AND** auto-load with a positive structured loaded list uses Loaded N tools, without the phrase Found and loaded
- **AND** a present but empty loaded list does not claim that search results were loaded

#### Scenario: Skill tool families

- **WHEN** structured search_skills or load_skill completes
- **THEN** search results can supply the skill count or no-result label and successful loading reads Skill ready with the supplied skill name when available
- **AND** newly loaded versus already loaded is not inferred from prose
- **AND** text-returning skill, skill_search, and skill_read retain their native text without fabricated counts or persistent activation state

### Requirement: Genie progress is a nested stream without repeated elements

The system SHALL present Genie execution details as nested events with the same row, disclosure, thought, payload, and lifecycle behavior as the parent stream. It SHALL reconcile native progress and final snapshots by their owning identities without repeating visible thoughts, queries, or results or conflating distinct sub-calls.

#### Scenario: Streaming snapshot followed by final output

- **WHEN** a Genie operation streams thinking, SQL, and a result and then returns a final snapshot containing the same artifacts
- **THEN** each artifact updates its existing child row
- **AND** the same content is not repeated in a sibling thought section, raw progress presentation, or second result block
- **AND** the Genie icon does not require a redundant adjacent Genie label

#### Scenario: Explicit native payload inspection

- **WHEN** a Genie row is opened in live activity or output-only history
- **THEN** the nested thought, query, and result rows precede a separate, initially closed raw request/response row
- **AND** raw payload renderers remain unmounted until that row is explicitly opened or the user expands all activity
- **AND** native request/response fields remain available through the existing bounded preview without duplicating semantic children

#### Scenario: Multiple Genie sub-calls

- **WHEN** two Genie messages reuse an attachment identifier
- **THEN** each message retains its own child artifacts in native order
- **AND** identity reconciliation does not merge the two messages

#### Scenario: Query details and final narrative

- **WHEN** Genie execution details contain query artifacts not explicitly placed in the final answer
- **THEN** those artifacts remain in execution details
- **AND** final-answer composition continues to follow the direct Genie presentation contract

### Requirement: Approval and completed-answer controls retain their owners

The system SHALL retain the existing approval card and completed-answer action row while reducing unnecessary space before approval. Readiness, decision controls, separate title and description, permissions, and export eligibility SHALL remain unchanged.

#### Scenario: Pending approval summary

- **WHEN** an approval description is still loading
- **THEN** the existing compact loading title remains and decision controls stay unavailable until ready
- **AND** tighter preceding spacing does not change the approval boundary

#### Scenario: Completed answer controls

- **WHEN** an answer completes
- **THEN** its existing copy, feedback, export, and authorized diagnostic actions remain available according to their existing policies
- **AND** event-only turns do not gain Markdown or PDF exports or non-durable raw-event downloads

### Requirement: Terminal state and replay remain consistent

The system SHALL derive live and historical presentation from native persisted messages and events with stable identities. A failed child SHALL NOT redefine overall turn lifecycle. Fatal errors SHALL remain visible when details are collapsed, and interrupted or cancelled work SHALL NOT remain animated or appear successfully completed.

#### Scenario: Failed child in a recovered turn

- **WHEN** one tool fails but the assistant recovers and completes its answer
- **THEN** the tool retains its error while the overall turn remains completed

#### Scenario: Interrupted activity-only turn

- **WHEN** a turn fails or is cancelled before producing answer text
- **THEN** its error or cancellation is visible with activity collapsed
- **AND** active child animation and clocks stop without relabeling unfinished work as successful

#### Scenario: Historical replay

- **WHEN** a completed or interrupted turn is reloaded
- **THEN** event order, known semantic labels, unique Genie children, errors, and available payloads agree with the terminal live view
- **AND** the UI does not maintain a second browser event collector to reconstruct that view

### Requirement: Dense presentation remains accessible and bounded

The system SHALL keep controls keyboard-operable, focus-visible, and usable at narrow widths. Expanded details and long histories SHALL remain lazy and bounded. Icon-only controls SHALL have accessible names; live timers SHALL NOT produce repetitive screen-reader announcements.

#### Scenario: Narrow layout

- **WHEN** the stream is viewed at a 390-pixel viewport with long labels, nested details, and payload controls
- **THEN** controls do not overlap or cause page-wide horizontal overflow
- **AND** reading order, usable touch targets, and timer/disclosure access are preserved

#### Scenario: Large payload and history

- **WHEN** a stream contains a thousand events and deeply nested or large payloads
- **THEN** collapsed payload renderers remain unmounted and visible history remains paged
- **AND** expansion does not bypass preview limits or alter the underlying event data

### Requirement: Delivery includes a complete presentation ownership audit

The change SHALL include an ownership and DRY audit of event elements and their construction logic. It SHALL leave no unresolved duplicated presentation policy in the touched flow. Shared behavior SHALL have one owner; semantic differences SHALL be supplied as data or configuration rather than copied UI and lifecycle logic.

#### Scenario: Audit before implementation acceptance

- **WHEN** the implementation is presented as complete
- **THEN** the review records the owners, removed duplicate paths, justified distinctions, and validation evidence
- **AND** it covers thought construction, recursive rows, disclosures, clocks, pulse, payload chrome, count labels, snapshot reconciliation, formatters, approvals, and answer actions
- **AND** a duplicate-code scanner alone is not accepted as proof of the audit
