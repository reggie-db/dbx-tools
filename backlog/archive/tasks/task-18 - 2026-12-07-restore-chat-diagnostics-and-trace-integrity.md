---
id: TASK-18
title: 2026-12-07-restore-chat-diagnostics-and-trace-integrity
status: Done
assignee: []
created_date: '2026-12-11T22:46:34Z'
updated_date: '2026-12-11T22:55:29Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/changes/2026-12-07-restore-chat-diagnostics-and-trace-integrity/doc-208
    -
    Migration-source-metadata-openspec-changes-archive-2026-12-07-restore-chat-diagnostics-and-trace-integrity.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-restore-chat-diagnostics-and-trace-integrity/doc-209
    - 2026-12-07-restore-chat-diagnostics-and-trace-integrity-design.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-restore-chat-diagnostics-and-trace-integrity/doc-210
    - 2026-12-07-restore-chat-diagnostics-and-trace-integrity-evidence.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-restore-chat-diagnostics-and-trace-integrity/doc-211
    - 2026-12-07-restore-chat-diagnostics-and-trace-integrity-proposal.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-restore-chat-diagnostics-and-trace-integrity/doc-212
    - 2026-12-07-restore-chat-diagnostics-and-trace-integrity-release-notes.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-restore-chat-diagnostics-and-trace-integrity/specs/chat-diagnostic-navigation/doc-213
    -
    2026-12-07-restore-chat-diagnostics-and-trace-integrity-specs-chat-diagnostic-navigation-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-restore-chat-diagnostics-and-trace-integrity/specs/chat-trace-observability/doc-214
    -
    2026-12-07-restore-chat-diagnostics-and-trace-integrity-specs-chat-trace-observability-spec.md
  - >-
    backlog/archive/docs/history/changes/2026-12-07-restore-chat-diagnostics-and-trace-integrity/doc-215
    - 2026-12-07-restore-chat-diagnostics-and-trace-integrity-tasks.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source change was already archived. Done preserves that recorded disposition, including any documented deferred or waived acceptance.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 1.1 Record an evidence matrix for current `main` covering the per-turn root and descendant topology, browser-visible trace id, bounded request/response previews, session and user attribution, selected model, Genie-use and authentication tags, status/error/timing fields, and valid versus invalid Unity Catalog promotion destinations; verify every row cites the focused test, Phoenix span, or trace-info response that proves whether the behavior is present or regressed.
- [x] #2 1.2 Run `bun scripts/chat-trace-probe.ts` for at least two turns on one thread against the same app, agent, and model configuration, and save cold/warm measurements for first visible output, visible completion, `data-response-complete`, terminal `finish`, response close, and the Phoenix span waterfall; verify the baseline explicitly identifies untraced gaps and any post-generation delay without changing application code.
- [x] #3 1.3 Compare only the missing evidence-matrix rows with commit `f558808b9d4821f001928395d4d66e52586c021d` and the current `_telemetry.ts`, `mlflow.ts`, and trace-topology tests; verify the implementation notes name the minimal metadata or topology behavior to restore and explicitly reject a wholesale telemetry or provider revert.
- [x] #4 2.1 Add browser-safe Zod contracts in `@dbx-tools/shared-mastra` for diagnostic ownership, nullable authorized diagnostic destinations, the manager-gated Genie conversation-link response, and the non-transient `data-mlflow-trace` part, with `.describe()` coverage and no workspace credentials or permission details; verify `bun run --filter '@dbx-tools/shared-mastra' test` covers valid values, malformed trace ids, absent links, and rejected extra or sensitive fields.
- [x] #5 2.2 Add shared route constants/builders for the direct Genie diagnostic-link endpoint and use the existing shared client-config base-path contract rather than duplicating route strings; verify shared route round-trip tests cover alias encoding and that `rg` finds no new hard-coded plugin route in node or UI source.
- [x] #6 2.3 Reinspect the concurrent shared Databricks workspace URL owner before implementation, add or reuse one canonical Genie conversation URL builder for `/genie/rooms/<spaceId>/chats/<conversationId>`, and avoid overwriting unrelated working-tree changes; verify table-driven URL tests cover host normalization and identifier encoding and that the UI package contains no duplicated Genie path literal.
- [x] #7 3.1 Implement an OBO-only manager capability probe in `@dbx-tools/appkit-mastra` using `genieListConversations({ includeAll: true, pageSize: 1 })`, with a short signed-in-user-and-space-scoped cache and no service-principal fallback; verify focused tests cover confirmed `CAN MANAGE`, denial, unsupported behavior, cancellation, failure, identity separation, cache expiry, and bounded revocation exposure.
- [x] #8 3.2 Implement the configured-alias diagnostic route that validates the requested conversation id, invokes the manager capability probe, and returns either the server-built exact Genie conversation URL or `url: null`; verify route tests prove failures are fail-closed, errors do not disclose workspace responses, and ordinary direct Genie chat/history routes remain unchanged.
- [x] #9 3.3 Add a pending-promise isolation test showing a slow or never-resolving manager probe cannot delay stream creation, first chunks, terminal delivery, cancellation, or a second turn; verify the test observes chat completion before releasing the diagnostic promise and contains no elapsed-time assertion.
- [x] #10 3.4 Document the manager-only direct Genie diagnostic action, fail-closed behavior, and required existing Genie API scope in the appkit-mastra and UI package READMEs; verify `bun run docs:check-readmes`, `bun run docs:check-source`, and `bun run docs:link-check` pass for the edited documentation.
- [x] #11 4.1 Add explicit diagnostic ownership to `MastraPluginClient` and `GenieChatClient`, retaining MLflow ownership for Mastra conversations even when they invoke Genie; verify client tests cover direct Genie, Mastra-only, and Mastra-with-Genie-tool ownership without inspecting message contents.
- [x] #12 4.2 Resolve MLflow experiment capability once per authenticated Mastra client and the Genie conversation link only after the active direct Genie conversation id is known, using independent query/cache state that is never awaited by chat start, history hydration, or stream completion; verify UI tests with controllable pending requests show messages render and new turns complete while diagnostic discovery remains pending or fails.
- [x] #13 4.3 Update the existing assistant footer action to open the owner-specific exact destination and expose `Open MLflow trace` or `Open Genie conversation` as its accessible name and tooltip, while omitting the action when authority or identity is missing; verify component tests cover live and reloaded direct Genie history, live and reloaded Mastra history, non-manager viewers, legacy messages, and external-link handling.
- [x] #14 4.4 Confirm feedback, export, visualization, cancellation, conversation switching, and assistant response status remain unchanged when the diagnostic action is absent, pending, or later appears; verify the affected `@dbx-tools/ui-mastra` regression tests pass and add focused coverage for action appearance without message-layout or terminal-state changes.
- [x] #15 5.1 Add a trusted server-owned request-context key for the active MLflow trace id, strip any inbound browser value, and populate it only from the trace selected by chat telemetry; verify appkit-mastra tests reject forged request-context and stream-part values while preserving the server-created per-turn id.
- [x] #16 5.2 Implement a small Mastra output processor, following the existing follow-up-suggestions processor pattern, that merges one validated non-transient `data-mlflow-trace` part into the completed assistant message while retaining the existing response header and transient early-delivery part; verify processor and stream tests cover message persistence, early delivery, ingress without headers, duplicate-value deduplication, malformed ids, and chunk ordering before terminal completion.
- [x] #17 5.3 Hydrate `feedbackByMessage` and per-message MLflow destinations from validated persisted trace parts instead of resetting trace state for every history load; verify history tests restore the exact live trace after reload, leave legacy messages unchanged, and never render the trace metadata as answer content.
- [x] #18 5.4 Prove direct Genie messages do not receive the Mastra persisted trace part and continue to use their Genie conversation id as diagnostic identity; verify direct Genie live/history tests contain no MLflow trace action or persisted trace metadata.
- [x] #19 6.1 Centralize trace-destination parsing across `MLFLOW_UC_CATALOG`, `MLFLOW_UC_SCHEMA`, `MLFLOW_UC_TABLE_PREFIX`, and fully qualified `MLFLOW_UC_TRACE_PREFIX`, with an explicit precedence decision for invalid explicit configuration versus experiment-linked discovery; verify configuration tests cover valid three-part values, a bare prefix, empty segments, absent promotion, and an experiment-linked fallback without printing unrelated environment values.
- [x] #20 6.2 Emit one stable actionable diagnostic for an invalid explicit destination that names the required `catalog.schema.prefix` form, disable only trace-info promotion, and keep independently configured raw OTLP span export and chat available; verify telemetry tests capture the single diagnostic and still observe exported spans and completed chat.
- [x] #21 6.3 Restore only evidence-matrix fields missing from current trace-info promotion, using bounded previews and safe fixed tags for request, response, timing, session, user, model, Genie-use, authentication mode, status, and configured trace tags; verify focused MLflow tests cover success, Genie use, errors, truncation, and exclusion of tokens, credentials, connection details, SQL, unrestricted tool payloads, and unsafe integration errors.
- [x] #22 6.4 Preserve the single AppKit OpenTelemetry provider and descendant topology, keep promotion bounded and asynchronous, and prohibit per-turn initialization, `forceFlush()`, provider shutdown, or awaited promotion; verify trace-topology and lifecycle tests use pending exporter/promotion promises to observe terminal response delivery first and assert those process-level operations are absent from the turn path.
- [x] #23 6.5 Update appkit-mastra configuration and telemetry documentation with the fully qualified trace destination requirement, independent OTLP behavior, bounded promotion fields, and shutdown-only flushing; verify `bun run docs:check-readmes`, `bun run docs:check-source`, and `bun run docs:link-check` pass.
- [x] #24 7.1 Run the focused shared-mastra, appkit-mastra, and ui-mastra test suites plus their package builds, and verify failures caused by this change are resolved without modifying unrelated packages or generated artifacts.
- [ ] #25 7.2 Run `bun run format:check`, `bun run docs:check-source`, `bun run docs:check-readmes`, `bun run docs:link-check`, `bun run test:changed`, and `bun run build`; verify all relevant lanes pass or record unrelated pre-existing failures separately without weakening tests or gates.
- [x] #26 7.3 Run `backlog/docs validate restore-chat-diagnostics-and-trace-integrity --strict` and `git diff --check`, then inspect the final diff for one shared contract owner, one workspace URL owner, one OpenTelemetry provider, no duplicate route strings, and no unrelated working-tree changes.
- [x] #27 8.1 Repeat the baseline `bun scripts/chat-trace-probe.ts` scenario for at least two turns on one thread and compare cold/warm first output, visible completion, `data-response-complete`, terminal `finish`, response close, trace topology, metadata, and untraced gaps; verify the result shows no diagnostic or promotion dependency between generation completion and response close and no material regression toward the prior tens-of-seconds behavior.
- [ ] #28 8.2 Smoke-test both owners with an authorized environment: confirm a direct Genie manager opens the exact Genie conversation, a direct Genie non-manager receives no action while chat remains usable, and a Mastra conversation that calls Genie opens its exact MLflow trace after live completion and after history reload; verify the observed destinations match the configured workspace, space, conversation, experiment, and trace ids without exposing them to unauthorized viewers.
- [x] #29 8.3 Prepare release notes describing manager-gated Genie history navigation, durable Mastra trace links, qualified trace-destination validation, and non-blocking telemetry safeguards; verify the release candidate contains the runtime evidence and focused test results needed for a separately authorized dbx-tools release.
<!-- AC:END -->
