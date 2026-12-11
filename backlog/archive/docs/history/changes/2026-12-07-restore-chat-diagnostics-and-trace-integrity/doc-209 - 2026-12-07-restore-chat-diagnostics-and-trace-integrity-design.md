---
id: doc-209
title: 2026-12-07-restore-chat-diagnostics-and-trace-integrity - design
type: other
created_date: '2026-12-11T22:45:35Z'
updated_date: '2026-12-11T22:58:58Z'
---
> Imported supporting material for [TASK-18](../../../../tasks/task-18%20-%202026-12-07-restore-chat-diagnostics-and-trace-integrity.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Design

## Context

See `proposal.md` for motivation and the two capability deltas for the behavioral contract.

The historical footer action was introduced on October 8, 2026 as an MLflow experiment link and changed on October 29 to a per-trace MLflow link. Direct Genie support landed between those changes, but no historical implementation in this repository linked the footer to the Genie history explorer. This plan therefore restores the intended diagnostic affordance while adding the correct owner-specific Genie destination rather than claiming an old Genie link existed.

Current ownership is split across three packages:

- `@dbx-tools/appkit-mastra` owns direct Genie routes, OBO clients, chat trace topology, trace-info promotion, and the trusted request context.
- `@dbx-tools/shared-mastra` owns browser-safe route and data-part contracts.
- `@dbx-tools/ui-mastra` owns the footer action, conversation hydration, and the `MastraPluginClient` / `GenieChatClient` distinction.

The direct Genie client already knows that Genie owns the conversation and maps the active thread to a Genie conversation id. Mastra streams already publish a server-created trace id through a response header and transient stream part, but `useChatHistory()` replaces `feedbackByMessage` with an empty object, so the trace id is not recoverable after a memory-backed reload.

Trace enrichment was restored in commit `f558808b9` and later refactored into the current AppKit-owned OpenTelemetry provider and `_telemetry.ts`. The current source still contains an `invoke_agent` span processor and asynchronous V4 trace-info promotion. The observed RaceTrac failure is therefore not evidence that all tracing was removed: raw spans export, while a bare `MLFLOW_UC_TRACE_PREFIX` prevents trace-info promotion because the runtime requires `catalog.schema.prefix`. Implementation must establish the current failing invariant before restoring any historical code.

## Goals / Non-Goals

**Goals:**

- Give direct Genie and Mastra conversations different, correct diagnostic destinations without heuristics based on tool calls.
- Fail closed for Genie manager authorization while retaining normal OBO chat access.
- Persist the server-created Mastra trace identity with the completed assistant message so history can restore trace links and feedback.
- Preserve the single AppKit OpenTelemetry provider and existing nested span topology.
- Repair only trace metadata or configuration behavior proven missing from current main.
- Make first output, visible completion, terminal delivery, and subsequent turns independent of diagnostic lookup, promotion, and exporter flush latency.

**Non-Goals:**

- Give non-managers access to all Genie conversations or broaden Genie permissions.
- Redirect a Mastra conversation to Genie merely because an `ask_genie` tool ran.
- Store full prompts, answers, credentials, forwarded tokens, SQL, or unrestricted tool payloads for debugging.
- Reintroduce the old experiment-level link when a per-message destination is unavailable.
- Create a second OpenTelemetry provider, re-export spans through MLflow, or synchronously flush telemetry after a turn.
- Modify a consuming application's bundle configuration or deploy an application as part of the dbx-tools implementation change.

## Decisions

### D1. Model diagnostic ownership explicitly in the chat client

`MastraPluginClient` will retain an MLflow diagnostic owner and `GenieChatClient` will declare a Genie diagnostic owner. The chat driver will select the footer destination from that owner, not from message contents, feedback mode, or the presence of Genie tool output.

The UI will continue to render one icon action in the existing assistant footer. Its accessible label and tooltip will name the actual destination: `Open MLflow trace` or `Open Genie conversation`.

**Alternative: inspect the message for Genie tool results.** Rejected because a Mastra-owned turn can call Genie and still belongs in MLflow.

**Alternative: show both actions.** Rejected because direct Genie has no supervisor trace as its primary history and the requirement is one clear owner-specific diagnostic destination.

### D2. Prove Genie manager access with the existing Genie API scope

Add an OBO-only route under the configured direct Genie alias that resolves a diagnostic link for one conversation. The route will call `genieListConversations` with `includeAll: true` and a minimal page size as a capability probe. The installed Genie SDK documents that `includeAll` requires at least `CAN MANAGE`, so success proves the exact management capability without adding the workspace access-management OAuth scope or reproducing ACL evaluation.

The result will be cached for a bounded period by signed-in resource and Genie space. A denied, unsupported, canceled, or failed probe returns `url: null`; it never falls back to the app service principal. Cache identity changes invalidate the result, and revocation exposure is bounded by the short cache lifetime.

The route will build the exact workspace URL on the server from the workspace host, configured space id, and requested conversation id. It will reuse the repository's canonical Databricks workspace URL owner if that concurrent work is present when implementation begins; it will not add a second UI-path mapping.

**Alternative: call the generic permissions API.** Rejected because it requires broader permission APIs/scopes and duplicates principal/group permission resolution.

**Alternative: publish the space id and workspace host to the browser and construct links there.** Rejected because it duplicates Databricks UI path ownership and makes authorization state easier to misuse.

### D3. Resolve diagnostic authorization asynchronously from the chat lifecycle

The UI will request the MLflow experiment capability once per authenticated client and the Genie conversation link when the active direct conversation changes. These requests run in independent hooks or client caches and are never awaited by stream creation, stream consumption, history rendering, or terminal-state transitions.

A newly created direct Genie thread has no conversation id until the stream announces one. The UI will request its link only after adopting that id. Historical direct Genie threads already use the conversation id as the thread id, so the same lookup path works after reload.

**Alternative: resolve authorization in `clientConfig()`.** Rejected because client configuration is static and not request-scoped to the signed-in OBO identity.

**Alternative: resolve on every message render.** Rejected because it produces duplicate network calls and couples rendering to workspace latency.

### D4. Persist trace identity through Mastra's trusted output-message path

Keep the response header and transient stream part because they publish the trace id early and survive different ingress behavior. Add a server-owned request-context key for the active trace id, strip any inbound value before dispatch, and populate it only from the trace selected by chat telemetry.

Use a small Mastra output processor, following the existing follow-up-suggestions pattern, to merge a non-transient, schema-validated `data-mlflow-trace` part into the completed assistant response. A matching stream transform may emit that persisted part before the finish chunk. The client deduplicates the early transient copy and persisted copy by value.

History hydration will reconstruct `feedbackByMessage` from validated persisted trace parts instead of resetting the map unconditionally. Legacy messages without the part remain unchanged. Direct Genie messages do not receive this Mastra persistence part because their diagnostic identity is their Genie conversation id.

**Alternative: store trace ids only in browser persistence.** Rejected because memory-backed history loaded in another browser would still lose the action.

**Alternative: query Unity Catalog traces by thread and message during history load.** Rejected because it adds warehouse latency, requires ambiguous matching, and makes chat history depend on telemetry retention.

**Alternative: make the existing middleware-injected transient part non-transient.** Rejected because the middleware mutates the outgoing HTTP stream after Mastra's message persistence; it does not establish durable server history.

### D5. Preserve one trace topology and promote information asynchronously

The current AppKit provider remains the only deployed provider. The chat middleware selects the per-turn root, passes its trace and parent ids to Mastra's native tracing options, and lets model/tool/workflow spans remain descendants. Trace-info promotion continues from the exported `invoke_agent` span processor and must remain fire-and-observe: the span processor schedules bounded promotion and does not await it before closing the chat response.

Implementation begins with an evidence matrix against current main and commit `f558808b9`:

1. root and descendant span topology;
2. request/response previews;
3. user and session metadata;
4. selected model, Genie-use, and authentication tags;
5. error state and execution duration;
6. per-turn trace id visible to the browser;
7. valid and invalid UC trace destinations.

Only missing or regressed rows are restored. Historical provider, instrumentation, or promotion code is not copied wholesale, and no second provider is introduced.

**Alternative: revert the Mastra/AppKit simplification.** Rejected because later refactors include important single-provider, evented-run, and latency fixes; a broad revert risks duplicate spans and long completion gaps.

### D6. Validate trace destinations as a typed location

Centralize parsing of the Apps promotion destination into either the existing three explicit variables (`MLFLOW_UC_CATALOG`, `MLFLOW_UC_SCHEMA`, `MLFLOW_UC_TABLE_PREFIX`) or one fully qualified `MLFLOW_UC_TRACE_PREFIX`. A bare prefix is classified as invalid for promotion and produces one stable, actionable diagnostic that includes the required `catalog.schema.prefix` form without printing other environment values.

Experiment-tag discovery remains valid when no explicit prefix is supplied. An invalid explicit prefix must not silently replace a valid experiment-linked destination; implementation will either reject the explicit value at startup or ignore it and use the experiment-linked location, with tests fixing the selected precedence. Raw OTLP span export remains independent from trace-info promotion.

**Alternative: infer catalog and schema from unrelated environment variables.** Rejected because implicit cross-variable composition hides deployment mistakes and can point promotion at the wrong environment.

### D7. Use structural latency guards plus a two-turn runtime probe

Correctness tests will use controllable pending promises to prove that permission probes, MLflow promotion, and exporter flushes do not gate stream start or finish. Tests will assert that per-turn code never calls process-level initialization, `forceFlush()`, or provider shutdown.

Before implementation, record a baseline with `scripts/chat-trace-probe.ts` against the same app/model configuration for at least two turns on one thread. Repeat after implementation and compare first visible output, `data-response-complete`, terminal `finish`, response close, and the Phoenix waterfall. The release is blocked by a new untraced or diagnostic span between visible completion and terminal delivery, or by a material regression requiring diagnostic work to finish before the response closes.

No elapsed-time assertion belongs in routine unit tests. The runtime probe is the explicit performance gate that prevents a return to the previously observed tens-of-seconds completion behavior.

## Risks / Trade-offs

- **Genie uses a UI route that could change** → Keep the path in the canonical Databricks workspace URL owner, cover it with unit tests, and treat a future route change as one shared update.
- **`includeAll` is a capability probe rather than a dedicated permission method** → Use the installed SDK contract, request only one row, fail closed, and isolate the probe behind one function so a future permission API can replace it.
- **Persisted trace ids increase message metadata** → Store one validated 35-character identifier only; do not persist trace previews or authorization results in the message.
- **Two trace-id parts can appear in a live stream** → Treat the transient part as early delivery and the persisted part as durability; deduplicate by trace id and test chunk ordering.
- **Permission results can become stale** → Use a short, user-and-space-scoped cache and never cache across signed-in identities.
- **Trace-info promotion can outlive the HTTP response** → Keep pending operations bounded and observable, flush only during graceful shutdown or explicit tests, and never retain full response bodies.
- **Consumer configuration remains wrong after the package release** → Document the exact fully qualified setting and include an explicit consuming-app follow-up; dbx-tools must not guess a consumer's catalog or schema.
- **Concurrent dbx-tools work touches shared URL helpers** → Reinspect the working tree before applying, integrate with the owning change, and do not overwrite or regenerate unrelated files.

## Migration Plan

1. Capture the current focused tests and a two-turn runtime trace/latency baseline before changing telemetry.
2. Add the shared diagnostic and persisted trace-part contracts, then implement server routes/processors and UI routing with focused tests.
3. Validate the trace evidence matrix; repair only missing promotion or topology behavior and add invalid-location diagnostics.
4. Run focused package tests/builds, source-doc checks, formatting, OpenSpec strict validation, and the post-change runtime probe.
5. Release dbx-tools with notes that direct Genie managers receive Genie conversation links and Mastra history restores per-trace links.
6. Upgrade consumers separately. For RaceTrac dev, change the trace destination to a fully qualified value such as `dbxdemos_dev.store_intelligence_dev_traces.rtsi_dev`, run its bundle/config tests, and obtain explicit approval before deployment.

Rollback is a package-version rollback. Persisted trace parts are additive and ignored by older clients; the new diagnostic route is optional and returns no link on failure. No data migration or destructive workspace operation is required.
