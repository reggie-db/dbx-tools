---
id: doc-210
title: 2026-12-07-restore-chat-diagnostics-and-trace-integrity - evidence
type: other
created_date: '2026-12-11T22:45:36Z'
updated_date: '2026-12-11T22:58:58Z'
---
> Imported supporting material for [TASK-18](../../../../tasks/task-18%20-%202026-12-07-restore-chat-diagnostics-and-trace-integrity.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tracing implementation evidence

## Baseline (December 6, 2026)

Source: `cbaa4f18d` (v0.11.31). The existing demo on 8585 was left running.
A separate local instance on 8587 used `OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:6006`
and the same support agent and selected `databricks-gpt-5-6-luna` model for both turns.
No consumer configuration, workspace deployment, or telemetry provider was changed.

Command: `bun scripts/chat-trace-probe.ts --app http://127.0.0.1:8587 --turns 2 --turn-timeout 60`.
Thread: `probe-1796613407953`. Prompt on both turns: `print hello`.

| Metric (milliseconds from request)            |   Cold |   Warm |
| --------------------------------------------- | -----: | -----: |
| First byte / early trace part                 |    389 |    213 |
| First visible text                            | 17,216 |  8,876 |
| Text end                                      | 17,324 |  9,032 |
| Visible completion / `data-response-complete` | 20,428 | 12,142 |
| Terminal `finish`, `[DONE]`, response close   | 23,669 | 14,807 |
| Visible-to-terminal gap                       |  3,241 |  2,665 |

Cold trace: `7116a6572a9f53644e36f2a3f41903da`.
Warm trace: `bb1c571a135fe38168fa141b9626c94f`.

Phoenix waterfall (offset and duration in milliseconds):

```text
Cold
    0 23667 POST /chat/support
 2529   794   mastra.model.catalog.load
 3325    74   lakebase.query
 7239  2865   mastra.model.smart_router.select
10133   149     lakebase.query
 7266   128   lakebase.query
10424 13093   invoke_agent Support
10433   114     memory_operation MessageHistory
10969 12530     model_generation databricks-gpt-5-6-luna
15763  1559       agent_step Support
15776  1438         chat databricks-gpt-5-6-luna
16903   311         model_chunk Support
20881   444     processor_run AppKit memory turn saver
21326   989     memory_operation MessageHistory

Warm
    0 14806 POST /chat/support
  982  1340   mastra.model.smart_router.select
 2348    75     lakebase.query
 2401 12273   invoke_agent Support
 2402   167     memory_operation MessageHistory
 3102 11572     model_generation databricks-gpt-5-6-luna
 7329  1701       agent_step Support
 7333  1542         chat databricks-gpt-5-6-luna
 8633   241         model_chunk Support
12585   992     memory_operation MessageHistory
```

The baseline already contains post-answer memory work and untraced portions of
routing/model setup, generation-to-step-finish, and final completion. These are
not evidence that diagnostics caused the gaps, and this change does not claim
to eliminate them. No promotion or diagnostic authorization span appears here.

## Evidence matrix and minimal repair

| Invariant                            | Baseline evidence                                                                                       | Decision                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| One root with model/tool descendants | `appkit-mastra/test/trace-topology.test.ts`; Phoenix traces above                                       | Preserve AppKit provider and propagation                                   |
| Early browser trace identity         | `trace-topology.test.ts`; first SSE part in both measured turns                                         | Keep header and transient part                                             |
| Historical trace identity            | `ui-mastra/src/react/chat-history.ts` resets feedback state; no persisted part                          | Add trusted native output part and restore it on hydration                 |
| Request/response previews            | `appkit-mastra/test/mlflow.test.ts` clean-field promotion case                                          | Preserve text; remove raw structured/tool fallbacks                        |
| Session and user                     | Same promotion test verifies `mlflow.trace.session` and `mlflow.trace.user`                             | Preserve                                                                   |
| Model, Genie, auth tags              | Same promotion test verifies `agent`, `genie`, `obo_auth`; V4 test covers `sp_auth` and configured tags | Preserve                                                                   |
| Status and timing                    | V4 trace-info test checks request time, duration, state                                                 | Preserve; add error-path coverage                                          |
| UC destination                       | Separate parsers accept conflicting prefix shapes; Apps disables bare prefix only after discovery       | One exact three-segment parser; invalid explicit config disables promotion |
| Async export/promotion               | `persistAppMlflowTraceInfo` schedules a promise; shutdown owns flush                                    | Preserve; bound pending requests and timeout; sanitize failure logging     |

The focused pre-change runtime suite reported 43 passing tests. Comparison with
`f558808b9d4821f001928395d4d66e52586c021d` confirms async promotion and pending
tracking already existed. No missing topology or attribution warrants copying
the historical telemetry stack. A wholesale provider or instrumentation revert
is explicitly rejected.

## Implementation and ownership review

- `shared-mastra/feedback.ts` owns the strict trace payload and diagnostic
  contracts. The owner enum derives from the existing feedback destination
  schema, the Genie response picks the shared URL field, and its request picks
  the existing conversation-id field. Strict unknown-key rejection is retained.
  Native Mastra's extra part metadata is not copied into that strict payload.
- `shared-core/databricks-address.ts` remains the only workspace URL owner.
  Genie conversation URLs extend its existing workspace-object contract and
  round-trip parser. UI code has no separate Genie workspace-path mapping.
- Native Mastra output processors and `MessageList.add(..., { merge: true })`
  own persistence. The stream transform derives its chunk type from the installed
  `handleChatStream` API. Native `stream` and `generate` requests and the official
  chat route use the same ingress sanitization and trusted server context.
- AppKit's caller scope and the installed Genie SDK's `includeAll` capability
  own manager authorization. The existing cache package bounds process-local
  capability state. No ACL evaluator or service-principal fallback was added.
- MLflow's native `UnityCatalogLocation`, destination helpers, and `TraceInfo`
  own promotion contracts. The remaining `AppMlflowTraceInfo` parameter type is
  an in-process subset of `TraceInfo` plus local actor and error information;
  `TraceInfo.toJson()` remains the wire serializer.
- AppKit retains provider ownership. Promotion stays asynchronous, caps pending
  writes at 32, applies a five-second timeout, and never logs response bodies or
  transport exception details. The existing request-scoped discovery retry is
  now fire-and-observe rather than awaited during user-context stamping.
- Diagnostics and trace identity are passed to the view even when feedback is
  disabled. Client-scoped resolution prevents an old client's experiment link
  from appearing while a replacement client's lookup is pending.

## Post-change two-turn runtime gate

Same local instance configuration, agent, model and prompt as the baseline,
after a graceful restart of only the agent-owned instance on 8587. Phoenix's
existing listener was not restarted. No consumer deployment was performed.

Thread: `probe-1796615373806`.

| Metric (milliseconds from request)            |   Cold |   Warm |
| --------------------------------------------- | -----: | -----: |
| First byte / early trace part                 |    269 |    200 |
| First visible text                            | 16,551 |  9,670 |
| Text end                                      | 16,695 |  9,761 |
| Visible completion / `data-response-complete` | 20,086 | 12,917 |
| Terminal `finish`, `[DONE]`, response close   | 23,339 | 15,839 |
| Visible-to-terminal gap                       |  3,253 |  2,922 |

Cold trace: `c39c5fd67657ee72a5c9b800753a8849` (40 Phoenix spans).
Warm trace: `15575af0259217399a83807418f2ceb3` (37 Phoenix spans).
Both roots retain their model and memory descendants. Their request and response
attributes contain `print hello` and `hello`, not serialized envelopes. Both
streams deliver the early transient identity and the durable copy before finish.
A separate native memory-history request recovers exactly those two identities
from the completed assistant messages.

```text
Cold: offset, duration (milliseconds)
    0 23313 POST /chat/support
 2401  1230   mastra.model.catalog.load
 3633  1046   lakebase.query
 4680   129   lakebase.query
 8361  1181   mastra.model.smart_router.select
 9576   143     lakebase.query
 8387   102   lakebase.query
 9899 13291   invoke_agent Support
 9908   122     memory_operation MessageHistory
10415 12756     model_generation databricks-gpt-5-6-luna
15094  1574       agent_step Support
15108  1415         chat databricks-gpt-5-6-luna
16266   256         model_chunk Support
20495   483     processor_run AppKit memory turn saver
20979  1085     memory_operation MessageHistory

Warm: offset, duration (milliseconds)
    0 15837 POST /chat/support
 1138  1066   mastra.model.smart_router.select
 2232   171     lakebase.query
 2371 13335   invoke_agent Support
 2376   177     memory_operation MessageHistory
 2976 12730     model_generation databricks-gpt-5-6-luna
 7935  1824       agent_step Support
 7938  1731         chat databricks-gpt-5-6-luna
 9384   285         model_chunk Support
13352  1089     memory_operation MessageHistory
```

The cold terminal response improves by 330 ms; the warm response is 1,032 ms
slower. Visible-to-terminal gaps change by 12 ms and 257 ms, respectively.
Both retain baseline memory work and untraced portions of model setup and
completion. No diagnostic lookup or promotion span appears in that gap, and
pending-promise tests independently prove terminal delivery does not await
promotion or diagnostic resolution. These measurements do not claim that the
existing 3-second gap is fixed or statistically characterize model latency.

Raw local logs: `/tmp/dbx-tracing-phoenix-final.log`,
`/tmp/dbx-tracing-history-final.log`, and
`/tmp/dbx-tracing-phoenix-metadata.log`. The measurements and waterfall above
remain available when those temporary logs are removed.

## Verification and remaining release gates

Passed focused checks:

- Shared Mastra package: 18 tests.
- AppKit Mastra package: the final whole-package rerun after the request-context
  correction passes 286 Bun tests and 18 Vitest tests. The four affected runtime
  files also pass 56 focused tests, and native persistence/authorization pass
  8 focused Vitest tests, including native `stream` and `generate` dispatch.
- UI Mastra package: 215 tests, including feedback-disabled diagnostic state.
- Shared URL and diagnostic boundary files: 36 tests.
- Affected package TypeScript builds and source/test typechecks, ESLint,
  formatting, source documentation, generated README documentation, link checks,
  version alignment, generated Python binding freshness, and strict OpenSpec
  validation.
- Live OBO manager lookup: HTTP 200, exact workspace and conversation verified.
  The same endpoint without OBO credentials returns a null link. No credential
  or customer message contents are recorded here.

The initial broad `test:changed` and root `build` attempts are **not green**.
They overlapped and exposed five-second correctness deadlines, an AppKit
authentication mock assertion (`1 !== 5`), and twelve Vitest internal-state
errors. The latter were caused by the dynamic selector sending Vitest-owned
files through Bun. Contention alone does not explain those failures.
The root build's TypeScript, Python (149 tests), binding freshness, formatting,
and documentation lanes completed; its unit and integration lanes failed.
New lint findings in the tracing change were corrected and ESLint reran
successfully. No pristine-baseline comparison established that those failures
were pre-existing.

The validation follow-up fixes the owning runners rather than relaxing the
authentication assertion. Bun's native per-file isolation prevents process-global
fetch-hook state from leaking between files. Focused/changed selection reuses
the native Projen `TasksManifest` contract and its generated Vitest commands and
options, without mirrored task/step types. The AppKit focused runner passes its
85 Bun tests and 12 Vitest tests with
the original five-request assertion intact. Runner-policy regressions cover
isolation, selected-file routing, and preservation of native options.

Correctness runners now disable per-test elapsed deadlines. Affected ordering
and cancellation fixtures use controlled events/promises; clock-sensitive
assertions use fixed clocks; stream-completion assertions await terminal state
instead of racing a wall-clock deadline. Real process/readiness/debounce smoke
files are explicitly named `.smoke.test.ts` and selected in the integration tier.
A 142-test focused batch including the three renamed smoke files passes; the
subsequent fixed-clock and stream-completion batch passes 55 tests. These runs
do not replace the remaining full validation gate in task 7.2.

Final focused checks also pass the 35-test native Lakebox Vitest suite, 22
fixed-clock remote-skill tests, six filesystem-watcher tests, and 13 generated
task/repository-policy tests. The 36 changed package/engine test files and the
updated root policy test typecheck with their owning configurations and Bun
test types. Source documentation, generated README/skill freshness, 224-page
Markdown link checks, and formatting of 71 maintained changed files pass.
ESLint reports no errors; four import-order warnings in `.projenrc.ts` are also
present when linting that file from `HEAD` and were left outside this fix.

The original repository Slop report failed its JSON quality gate while exiting
zero. Inspection confirmed that the installed `review` command is reporting-only.
The generated `slop:review` task now uses the detector's native
`scan --project --ci-mode hard --ci-report` enforcement API with the repository
configuration; no local verdict parser or rule suppression was added.
Graphiti accounting admission and cancellation cleanup were decomposed while
retaining settlement and repeated-cancellation coverage (10 Python tests pass).
The native gate rejects the original accounting source with exit 1 and accepts
the corrected source with exit 0. The final repository-wide invocation reports
`verdict: pass`, `should_fail_build: false`, no threshold-failing files, and
exit 0 across 1,138 analyzed files. Informational findings remain; this does not
replace the manual contract-ownership review. Logs:
`/tmp/dbx-validation-slop-final.json`,
`/tmp/dbx-validation-accounting-tests-final.log`,
`/tmp/dbx-validation-appkit-focused.log`, and
`/tmp/dbx-validation-timing-final.log`.
The subsequent native project-mode scan of the final Projen engine source also
passes across 51 JavaScript/TypeScript files. A single-file `scan` does not
support TypeScript in this installed detector and reports a Python parse error;
that failed invocation was replaced with the supported project-mode scan.

The complete broad suites have not been rerun after these validation fixes.
Task 7.2 remains open; do not release on the earlier broad run's record.

Task 8.2 remains incomplete: only one authorized workspace identity was
available. The live manager and anonymous fail-closed paths are verified, but
an authenticated non-manager and the complete browser-based Mastra-with-Genie
live/reload navigation matrix still need an authorized smoke environment.
Mocks and anonymous access do not replace that check. No release, push,
consumer upgrade, or deployment is performed by this implementation task.
