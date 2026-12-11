---
id: TASK-34
title: Codex model catalogue compatibility plan
status: Done
assignee: []
created_date: '2026-12-11T22:46:41Z'
updated_date: '2026-12-11T22:55:36Z'
labels: []
dependencies: []
documentation:
  - >-
    backlog/archive/docs/history/documents/enhancements/doc-15 -
    Codex-model-catalogue-compatibility-plan.md
type: enhancement
ordinal: 6000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Imported existing repository work. The source document was already archived. Done preserves its recorded historical disposition.

Supporting documents retain the original scope, decisions, evidence, and dates. Acceptance criteria and check states were imported from the recorded checklist. Migration does not constitute a new implementation or verification run.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 Serialize reasoning levels as `{ effort, description }` objects.
- [x] #2 Emit the non-null enum value `web_search_tool_type: "text"`.
- [x] #3 Emit `supports_search_tool` separately, using discovered capabilities. Unsupported native search remains disabled.
- [x] #4 Preserve empty reasoning arrays for models without reasoning controls.
- [x] #5 Preserve OpenAI identities, Codex `system.ai.*` identities, ordering, visibility, and existing eligibility filters.
- [x] #6 Update regression tests for reasoning presets and enabled/disabled search.
- [x] #7 Record the contract in `AGENTS.md`.
- [x] #8 Add a bounded opt-in check that exercises actual `models_payload_with_capabilities` output with a supported Codex CLI version. Avoid a separately maintained copy of the schema or response.
- [x] #9 Cover parser acceptance and automatic HTTP discovery. Loading a `model_catalog_json` file alone does not prove remote refresh works.
- [x] #10 Use a loopback-only ephemeral HTTP server, synthetic authentication, and a temporary `CODEX_HOME`. Do not change the user's config, auth, or model cache; the fixture server does not need a Databricks profile or workspace credentials.
- [x] #11 Verify the expected model-list request and that every eligible fixture slug appears in `codex debug models`. Compare slug sets, not total counts, because Codex may merge its bundled entries.
- [x] #12 Include models with and without reasoning controls and native search. Preserve the existing family-filter tests.
- [x] #13 Enforce a timeout and clean up the server and child processes. Keep ordinary Rust tests independent of whether Codex is installed.
- [x] #14 Run the model-crate tests: all 19 integration tests passed.
- [x] #15 Build `dbx-model-proxy` successfully from the corrected source.
- [x] #16 Identify the current port-4000 listener and supervisor; do not reuse an old PID without checking it.
- [x] #17 Coordinate the restart with the existing stack's owner. The observed proxy was supervised with other services; terminating it directly could stop the entire stack.
- [x] #18 Preserve host, port, profile, authentication, and rate-limit settings. Do not automatically choose a replacement Databricks profile.
- [x] #19 Confirm the restarted process serves the corrected metadata. Building an executable does not update a process that is already running.
- [x] #20 Restart or refresh Codex as needed. Verify its effective provider URL points to localhost before checking `/model`.
- [x] #21 Add troubleshooting guidance to the owning documentation source, respecting generated-README rules. Explain the two envelopes, the `originator` header, and bundled fallback after invalid metadata.
- [x] #22 Explain why embeddings and unsupported families remain absent even when discovery works. Do not describe all custom-provider discovery as unsupported.
- [x] #23 Record the automatic-discovery and live-picker results here. Archive the plan under `backlog/docs/history/documents/enhancements` with its final status and archive date when the tracked work is complete.
<!-- AC:END -->
