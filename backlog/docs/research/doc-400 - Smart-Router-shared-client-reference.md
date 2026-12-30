---
id: doc-400
title: Smart Router shared client reference
type: specification
created_date: '2026-12-30T11:50:18Z'
updated_date: '2026-12-30T11:50:18Z'
---
# Smart Router shared client reference

Phase 0 reference for TASK-155.1. It records what the Unity Gateway shared client does at a pinned commit, so the model gateway can copy it. Source behavior only; no design decisions are made here.

## Source pin and files read

- Repo: `github.com/databricks/unity-gateway`, `main` at commit `b92e4c0f694bb3cce90a78e45410361927c0d691` (read from the GitHub tarball, 2026-12-30).
- `src/ucode/smart_routing/routing.py` (shared client, 1463 lines), `rationale.py`, `deadline.py`, `route_validation.py`, `config.py` (revision gates), `claude_routing.py`, `codex_routing.py`, `prompt_route.py`, `attachment_context.py` (`routing_payload_within`, `ROUTE_REQUEST_RESERVE_S`), `v2.py` (Claude first-prompt, spawn path, validation call sites, constants), `orchestrator.py` (partial: `pinned_pick`, `explorer_route_models`, `explorer_root_pick`, `_latest_full_claude_request`, `with_verbatim_brief`), `cowork_routing.py` (call sites only).
- Helpers: `ucode/databricks.py` (`http_retry_delay`, `_http_send_json`, `map_claude_family_models`), `ucode/ug_headers.py`, `ucode/workspace.py` (`workspace_headers`), `ucode/telemetry.py` (`ucode_user_agent`), `ucode/constants.py`.
- Not traced in full: `orchestrator.py` beyond the functions above, the payload shape built by `_routing_payload`, `codex_route_options`, `codex_interposer.py` and `claude_pty.py` (call sites only), and the body of `SELECTOR_HEADER_NAMES`.

## Constants (unity-gateway routing.py unless noted)

| Name | Value | Use |
|---|---|---|
| `ROUTER_NAME` / env `SMART_ROUTER_NAME` | `"stable"` | `route_selector.router_name` |
| `ROUTING_PATH` | `/ai-gateway/routing/v1/routes:select` | selection |
| `VALIDATION_PATH` | `/ai-gateway/routing/v1/routes:validate` | startup and toggle check |
| `MAX_ROUTE_OPTIONS` | 128 | route option cap |
| `REQUEST_TIMEOUT_S` | 30.0 | `_select_route` default |
| `CLAUDE_ROUTE_SELECTION_TIMEOUT_S` (v2) | 20.0 | Claude spawn and first-prompt selection default |
| `ROUTE_SELECTION_TIMEOUT_S` (prompt_route) | 20.0 | first-prompt selection cap |
| `CLAUDE_PROMPT_ROUTE_BUDGET_S` (prompt_route) | 10.0 | headless first-prompt budget |
| `SPAWN_ROUTE_BUDGET_S` | 10.0 | whole spawn budget (auth, attachments, selection) |
| `ROUTE_MAX_RETRIES` | 2 | retries after the first attempt (3 HTTP attempts max) |
| `ROUTE_RETRYABLE_STATUS_CODES` | {429, 503} | only these HTTP statuses retry |
| `ROUTE_RETRY_MIN_ATTEMPT_S` | 5.0 | a retry must leave this much time |
| `ROUTE_RETRY_AFTER_MAX_SECONDS` | 60.0 | Retry-After ceiling |
| `VALIDATION_TIMEOUT_SECONDS` (route_validation.py) | 10 | validate call default |
| `MAX_USER_INSTRUCTION_CHARS` / `_BYTES` | 8192 / 8192 | `latest_user_instruction` tail cap |
| `ROUTER_EFFORT_LEVELS` | ("high", "max") | only these router efforts are applied |
| `ROUTER_EFFORT_NONE_VALUE` | "provider_default" | sentinel, ignored silently |
| `CLAUDE_EFFORT_LEVELS` | low, medium, high, xhigh, max | rank ladder for clamping |
| `GPT_FALLBACK_EFFORTS` (constants.py) | (low, medium, high) | levels for GPT and Claude-on-Claude-route |
| `ROUTER_POLICIES_VERSION` env | preset-set; `""` or `"0"` means no policy | `policy_version` |
| `SPAWN_AGENT_TOOL_NAMES` (claude_routing) | ("agent", "task") | Claude spawn tools, case-insensitive |
| `_HTTP_GET_RETRY_BASE_SECONDS` / `_MAX_SECONDS` / `_AFTER_JITTER_SECONDS` (databricks.py) | 1.0 / 5.0 / 0.25 | backoff for `http_retry_delay` |

## Request: `POST {workspace}/ai-gateway/routing/v1/routes:select`

Body (`_select_route`):

```
{
  "route_options": [{"model": "<id>", "harness": "claude" | "codex"}, ...],  // always
  "task": {"prompt": "<task text>"},                                          // always
  "route_selector": {                                                         // always
    "router_name": "<SMART_ROUTER_NAME or stable>",
    "config": {"smart_router": {...}}                                         // only when set, see below
  }
}
```

`route_selector.config` is added only if `policy_version` is truthy or `attachment_context` is not None. Inside `smart_router`:

- `policy_version`: string, only when configured (`configured_policy_version()`; `"0"` and blank send nothing).
- `latest_user_instruction`: only when `policy_version` is set and the text is non-blank. It is the human's latest message, capped to the last 8192 characters and 8192 UTF-8 bytes (`capped_user_instruction`; lone surrogates replaced, a split codepoint dropped).
- `attachment_context`: present whenever the resolver returned a payload (not None), with or without `policy_version`. Payload shape not traced. It is user content and is never logged.

`task.prompt` by caller:

- Subagent spawn: `spawn_assignment(tool_input)`, the first non-blank plaintext of `prompt`, `description`, `message`. Fernet-looking tokens are rejected. Owner spawns on an orchestrated turn get the current request prepended by `with_verbatim_brief`.
- Claude first prompt: the prompt text. `latest_user_instruction` is the prompt too.
- Subagent `latest_user_instruction`: the latest complete user request from the transcript (`_latest_full_claude_request`), not the spawn task text.
- Codex and Claude spawns pass `policy_version` and `latest_user_instruction` only when a policy is set.

Route options (`route_options_for`): Claude is `_canonical_claude_models(model_ids)` (aliases unwrapped, empties dropped, dedupe, order kept), then `capped_route_models`, then `[(model, "claude")]` deduped by exact string. Codex is `codex_route_options(...)` with harness `"codex"`. Harness strings are `"claude"` and `"codex"`.

Headers. Later entries override earlier ones of the same name, case-insensitively:

1. `attribution_headers(harness, session_id, agent_id, harness_headers)`:
   - Claude: `x-claude-code-session-id`, `x-claude-code-agent-id` from the hook payload `session_id` and `agent_id`. `harness_headers` come from `ANTHROPIC_CUSTOM_HEADERS`.
   - Codex: `session-id`, `thread-id`, with `provider_http_headers()` as harness headers.
   - `User-Agent` defaults to `ucode_user_agent(ug_version())`, which renders as `ucode/<ver> (<os> <osver>; <arch>[; mdm])`, unless a harness header already set it. Absent or unsendable values are omitted.
2. `ug_headers()`: `UG_HEADERS` or `--header` lines (`Name: value`). Invalid lines are skipped.
3. `workspace_headers(workspace)`: selector headers, only on a multi-workspace host.
4. `Databricks-Model-Provider-Service: <provider>`, only when a launch provider is set.
5. `Authorization: Bearer <token>`, `Content-Type: application/json`.

## Deadline, retry, Retry-After

- Each call runs under an absolute deadline (`run_with_deadline`, `commit`). A result that arrives after the deadline is discarded and the call falls back.
- Attempt 1 uses `timeout`. Later attempts use `deadline - now`.
- Retry only on HTTP 429 or 503. Network errors, timeouts, and other HTTP statuses do not retry.
- Attempt loop: retry while `attempt <= ROUTE_MAX_RETRIES` (2), so at most 3 requests.
- Delay (`http_retry_delay(retry_after or None, attempt-1, retry_after_max_seconds=60)`):
  - If Retry-After parses as a non-negative float: `min(value, 60) + uniform(0, 0.25)` s.
  - If the header is absent, empty, non-numeric, or negative: `min(1.0 * 2**retry_index, 5.0) + uniform(0, min(0.25*backoff, 0.5))` s, so about 1 s then 2 s.
- Stop retrying if `now + delay + 5.0 > deadline`. The 429 or 503 reason is returned.
- Each retry records `HTTP_RETRY_COUNT`.

## Failure behavior (fail open)

`select_route` returns `(None, reason)`. Reasons are fixed strings or prefixes:

- `router returned HTTP <code>: <detail[:300]>`
- `router request failed: <exc>`
- `router returned no model selection`
- `router selected a model it was not offered: '<model>'`
- `router request timed out` (spawn budget spent or late result)

What callers do:

- `resolve_spawn_route` logs a sanitized reason (`HTTP <n>`, `router request failed`, or the fixed strings) and returns None. The spawn keeps its original model.
- Headless first prompt (`_route_print_mode_prompt`): returns None and Claude uses its default model. The PTY and interposer paths raise and fall back.
- Claude spawn fail-closed gate: only for revision `subagent_orch_v0_router_policies_v2_fail_closed` (`config.spawn_failure_denial_enabled`) and an active gate. A router miss then refuses the spawn with `ROUTER_SPAWN_FAILURE_REASON` ("Smart Router could not select a model for this agent; handle the task directly instead.") or `REVIEW_ROUTER_FAILURE_REASON` for reviewer roles, which is denied only when the root-model fallback would be declined. Other revisions stay fail-open.

## Response parsing (200 OK)

1. `route_selection[0].route_option.model` must be a non-empty string, else "no model selection".
2. The model must equal one offered model string exactly, else "not offered".
3. `rationale` (string, else `""`) becomes the display rationale through `format_rationale(route_selection[0], rationale)`. `raw_rationale` is kept only when it differs.
4. `params = route_selection[0].params` (dict or absent).
5. `params.reasoning_effort` (only when effort acceptance is on, i.e. `routed_effort_accepted`): `"high"` or `"max"` kept. `"provider_default"` ignored silently. Any other non-blank value logged at debug and dropped.
6. `params.canonical_model`: `_safe_explanation_text(value, 160)`.
7. `params.routing_explanation`: parsed by `_parse_routing_explanation`. Invalid values are dropped, not failing the decision.

Explanation validation:

- A JSON string is decoded if at most 65536 bytes. The dict has at most 32 keys and its JSON form at most 65536 bytes.
- `selected_model`: regex `[A-Za-z0-9][A-Za-z0-9._:\[\]-]{0,159}`, must map to the routed model.
- `summary`: sanitized, at most 2000 characters, non-empty.
- `task_understanding`: a list of at most 8 items, each sanitized to 240 characters, non-empty.
- `models`: at least 1 entry. Each has `id` (same regex), `name` (sanitized, 128), `reason` (sanitized, 1200, non-empty), `selected` and `considered` booleans with `selected` implying `considered`.
- `quality_estimate` and `routing_score`: finite, |x| <= 1e12. `estimated_cost_usd`: finite, >= 0.
- `components` and `difference_from_winner`: at most 8 keys matching `[A-Za-z][A-Za-z0-9_. -]{0,63}`, finite values, |x| <= 1e12.
- The model ids must map exactly to the offered set with no duplicates, and the selected ids must equal `[selected_model]`.
- Optional `formula`: sanitized, 500 characters.
- `session_id` and `tool_use_id`: at most 256 UTF-16 units, no control characters. Then `resolve_spawn_route` drops the explanation if these do not match the request.

`_safe_explanation_text(value, limit)`: strip ANSI CSI sequences, replace control characters (`\x00-\x1f`, `\x7f-\x9f`) with spaces, collapse whitespace, trim, cut to the limit, return None if empty.

`stored_explanation` (persisted picks) uses an allowlist: `summary` 2000, `selected_model` 128, `name` 128, `reason` 1200, plus `id`, `selected`, `considered`.

## Effort clamping

- Router levels: only `high` and `max` pass. Anything else is None.
- Claude spawn and first prompt: `routed_effort_level(effort, model, read_catalog=False, claude_route=True)`. The model's levels are `(low, medium, high)` for `gpt-*` (outside pre-reasoning prefixes) and for `claude-*` on the Claude route, and `()` otherwise, so no effort is applied.
- Codex spawn: `routed_effort_level(effort, model)` with the default catalog read, hosted table, and family rules. The hosted table is `CODEX_HOSTED_MODELS`, and on the Claude route it is filtered to low, medium, high.
- `nearest_effort(effort, supported)`: exact match; else the highest level at or below the requested rank; else the lowest level above; None if nothing is known. Ranks: low < medium < high < xhigh < max. So `max` clamps to `high` on the Claude route.
- The applied value goes to `updated_input["reasoning_effort"]`, and only when the spawn did not already carry `effort` or `reasoning_effort`.

## Rationale formatting (rationale.py, task_v3)

`format_rationale` changes the text only when `params.router_version == "task_v3"`, `task_tier` and `served_tier` are each `Low`, `Medium` or `High`, and `served >= task`. Otherwise the raw rationale is returned.

- `evidence_spans` must be exactly one string, else raw.
- The generated ending is `' Request: “<evidence>”.'`, plus `' Your configured model availability requires service at <served>.'` when the tiers differ. If the raw rationale lacks the ending, raw is returned.
- Reason:
  - `profiler_status == "unavailable"`: only when task and served are both `High`, giving "The task could not be assessed, so a high-capability model was selected."
  - `profiler_status == "ok"` with a `task_profile` dict: the first match of this table, else the fallback below, else raw.
    - `localization_burden=open_search`: "This task needs investigation to find what needs attention."
    - `scope=cross_cutting`: "This task spans several components."
    - `environment_burden=live_external`: "This task depends on live systems or data."
    - `reasoning_depth=open_ended`: "Solving this task requires exploring possible approaches."
    - `verification_strength=weak`: "There is no clear way to check the result of this task."
    - `scope=connected`: "This task involves several related components."
    - `reasoning_depth=multi_step`: "This task involves several dependent steps."
    - `localization_burden=bounded_search`: "This task needs a focused search."
    - Fallback when `localization_burden=explicit_target` and `scope=localized`: "This task has a clear target and limited scope."
  - Any other status: raw.
- If the tiers differ, `" A higher-tier model was selected because the requested tier isn't available."` is appended to the reason.
- The result is `reason` joined with any custom notice that followed the generated ending. The quote and availability sentence are removed.

## Route option construction, dedupe, cap

- Claude: canonical ids, then `capped_route_models`, then exact-string dedupe.
- `capped_route_models`: at or below 128 returns unchanged, in order. Over 128, the highest-versioned model of each Claude family (opus, sonnet, haiku, via `map_claude_family_models`) goes first, then the rest in original order, deduped, truncated to 128.
- Codex: `codex_route_options`, harness `"codex"`, exact-string dedupe (not traced in full).
- Explorer spawns on a delegating turn: `explorer_route_models` keeps only models whose blended price is at most `EXPLORER_MAX_ROOT_SHARE` times the root's. If none qualify, the explorer stays on the root model (`explorer_root_pick`) and no router call is made.

## When routing is skipped

`spawn_skip_reason` (Claude `resolve_spawn_route`):

- `not_a_spawn`: the tool name is not in `("agent", "task")`.
- `invalid_input`: `tool_input` is not a dict.
- `explicit_model`: `tool_input.model` is non-blank and not `inherit` (case-insensitive). The spawn keeps its model.
- `no_assignment`: no plaintext `prompt`, `description` or `message`.

Also skipped: forks and resumes (exempt from the gate), an empty route catalog (`empty_catalog`, gate only), and spawns with a pinned pick.

## Per-spawn pinning

- `pinned_pick`: on a delegating turn, owner spawns reuse the turn's pick from a pick file rather than re-routing. Not used when a skill is active mid-turn.
- `explorer_root_pick`: an explorer with an empty filtered menu uses the root model.
- Each decision is written to a decision record (`write_decision_record`), and `record_subagent_start` reconciles it with the actual model. There is no route-result TTL cache.

## routes:validate

- Path: `POST {origin}/ai-gateway/routing/v1/routes:validate` (`workspace_origin`).
- Body: `{"route_options": [{"model", "harness"}], "route_selector": {"router_name": ...}}`. No `task`, no attribution, no `config`.
- Headers: `ug_headers()`, `workspace_headers`, `Authorization`, `Accept: application/json`, `Content-Type`, and the provider header if set (via `_http_send_json`). No attribution headers.
- Timeout: `VALIDATION_TIMEOUT_SECONDS` = 10. `retry_on_timeout` (one extra attempt, late first verdict accepted) is used only by Cowork SessionStart.
- When it runs:
  - Claude launch: `route_validation.start` in the background after session setup, unless `ISAAC_LAUNCH_MODE` is the Omnigent mode (v2.py ~2305).
  - Codex app-server launch on non-Windows (v2.py ~2817).
  - The `/smart-router on` toggle (`validate_claude_model_list`, v2.py ~1330; `codex_routing.py` ~79; Cowork `cowork_routing.py` ~420).
- Verdict:
  - HTTP 404: `routing_disabled: false` (flag off, routing stays on, nothing recorded).
  - `is_supported == false`: `routing_disabled: true` with eligible, ineligible (with reason) and available route options.
  - Failure: `routing_disabled: true` with `validation_failed` and one reason: "Smart Router didn't respond in time", "Smart Router returned an error (HTTP n)", "Smart Router couldn't be reached", "Smart Router check failed unexpectedly", or "Smart Router returned an unexpected response".
  - Success: `routing_disabled: false`. Published to the session's validation result file with `validation_ms`.

## Genie Code v0.6.0

Static (verified against the release sidecar, sha256 `771ccdacb3028eb54c40556ccbfb25b32d65d698463e70e26eb1a9e419998ddb`; the sidecar holds only the hash):

- `bin/genie` (308 MB arm64 Mach-O), `bin/genie-code-mode-host`, `genie-path/databricks`, `genie-path/rg`. Zero hits for `routing/v1`, `routes:select`, `routes:validate`, `router_name`, `route_options`, `route_selector`, `smart_router`, `smart-router`, `policy_version`, `latest_user_instruction`, `attachment_context`, `task_v*`, `served_tier`, `task_tier`, `routing_explanation`, `canonical_model`, `x-claude-code`, `ROUTER_POLICIES`, `route_selection`, `UG_HEADERS`, `Databricks-Model-Provider-Service`, or "Smart Router".
- Only `/ai-gateway/` hits are Codex paths: `/ai-gateway/codex/v1`, `/ai-gateway/clients/`, `/ai-gateway/mcp-services/`. Unity Gateway hits are unrelated Codex strings.
- Codex-derived config: `CODEX_HOME`, `CODEX_SQLITE_HOME`, `GENIE_HOME` (default `~/.genie`, override by env), `RUST_LOG`, a `--log-level` string, `genie exec [OPTIONS] [PROMPT]` with `--json`, `--ephemeral`, `--sandbox`. Config is `$GENIE_HOME/config.toml`. `--profile` selects a Genie config layer, not a Databricks profile.
- Session and identity headers, as strings: `x-codex-turn-metadata` (JSON with session and thread ids), `x-codex-window-id`, `x-codex-installation-id`, `x-codex-parent-thread-id`, `x-openai-subagent`, `x-openai-originator` (genie exec sets an originator override). No `x-claude-code-*` string. The `session-id` and `thread-id` matches are substrings of `mcp-session-id` and JSON keys, not request headers.

Live (one attempt):

- Profile `FEVM-REGGIE-PIERCE-AWS` resolved with `dbx auth profile` (the profile file was not read directly; a hook blocks that).
- Command: `genie exec --skip-git-repo-check --sandbox read-only --json "Reply with the word ok"` with `GENIE_HOME` in a temp dir, `DATABRICKS_CONFIG_PROFILE` set, `RUST_LOG=debug`, and a 300 s timeout.
- Result: exit 1 with "Genie onboarding is not complete. Run `genie` to finish setup before running Genie non-interactively." No model request, no `routes:select`, no session headers observed. Interactive onboarding was not performed. No processes were left running.
- Conclusion: static evidence says v0.6.0 has no Smart Router client. Live routing and model-request headers are unverified.

## Differences from dbx-tools gateway today

Compared with `packages/js/node/appkit-model-gateway/src/smart-router.ts` and `packages/js/shared/model-gateway/src/smart-router.ts`:

1. Router name: dbx uses `SMART_ROUTER_NAME = "task_v3"`. Unity uses `"stable"`, overridable by env. In unity, `task_v3` is the `params.router_version` that the rationale formatter reads, not the router name.
2. Body: dbx sends only `route_options`, `task.prompt`, and `route_selector.router_name`, and its schemas are `.strict()`. There is no `config.smart_router` (no `policy_version`, `latest_user_instruction`, `attachment_context`).
3. Headers: dbx `invokeSmartRouter` sends only `content-type` through `fetchWorkspace`. No attribution, User-Agent, `UG_HEADERS`, or provider header.
4. Timeouts: dbx uses `smartRouterTimeoutMs` = 10 000 ms (minimum 100). Unity uses 20 s for Claude selection, a 10 s spawn budget, and 30 s as the library default.
5. Retries: dbx none. Unity retries 429 and 503 up to 2 times, honoring Retry-After.
6. Errors: dbx throws `SmartRouterError` (404 for a 404, otherwise 503) with up to 500 characters of detail. Unity returns a reason and fails open. Dbx callers in `gateway.ts` were not traced.
7. Pick matching: dbx normalizes model ids (strips path, `databricks-`, `system.ai.`, lowercases) and checks harness. Unity requires an exact string match to an offered model and does not check the pick's harness.
8. Explanations and effort: dbx passes `params` and raw `rationale` through, with no `routing_explanation` validation, no `canonical_model`, no `reasoning_effort` clamping, and no task_v3 rationale formatting.
9. Dedupe: dbx dedupes by harness plus normalized model. Unity dedupes exact strings only.
10. Cap: dbx has no route option cap. Unity caps at 128 with Claude family preference.
11. Capability check: dbx `isEnabled` is a memoized live probe through `routes:select` with a fixed probe task (probe TTL 300 s, refresh 3600 s). Unity uses `routes:validate` at launch and on toggle, with a 10 s timeout and disable semantics.
12. Pinning and cache: dbx caches results in the AppKit cache keyed by logical-turn hash, with `smartRouterRouteTtlSeconds` = 21 600. Unity pins per turn through a pick file and records decisions, with no TTL cache.
13. Eligibility: dbx pre-filters targets by capability (tools, reasoning, structured output, image, and so on) and by explicit effort. Unity sends the list as is and filters by harness, family and price.
14. Failure policy: dbx throws for the caller to handle. Unity fails open, with an optional fail-closed gate for Claude spawns.
15. Deadlines: dbx uses `AbortSignal.timeout`. Unity uses an absolute deadline that discards late results.

Defaults to revisit rather than copy: dbx's 10 s timeout, 4096-token context budget, 300 s probe TTL, 3600 s probe refresh, and 21 600 s route TTL. Unity's values above are source constants, not recommendations.

## Not verified

- `orchestrator.py` beyond the cited functions, the attachment payload shape, `codex_route_options`, the Codex interposer and PTY paths, `SELECTOR_HEADER_NAMES`, and `_http_send_json`'s User-Agent behavior.
- Genie v0.6.0 live routing and model-request headers (blocked by onboarding).
- Whether `ROUTER_POLICIES_VERSION` presets (`SMART_ROUTER_CONFIG_VERSION`) map to specific policy strings beyond the names in `config.py`.
