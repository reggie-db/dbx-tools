---
id: TASK-91
title: Replace preferUserToMachine with an ordered preferAuthType list
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T07:09:48Z'
updated_date: '2026-12-12T08:03:16Z'
labels:
  - auth
  - cli
dependencies: []
references:
  - packages/js/node/auth/src/_profile-config.ts
  - packages/js/node/auth/src/config.ts
  - packages/js/cli/dbx-tools/src/auth/options.ts
  - packages/js/shared/auth/src/config.ts
  - packages/js/cli/dbx-tools/test/auth-cli.test.ts
priority: medium
type: feature
ordinal: 33000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
`preferUserToMachine` (boolean, default true in the CLI and in `resolveProfileName`) only covers one case. When no profile is explicit, `resolveProfileName` picks a profile by: requested name, `[__settings__] default_profile`, `DEFAULT`, the sole profile, then `DEFAULT` as fallback. If the pick is an OAuth M2M profile and exactly one `databricks-cli` profile targets the same host, it switches to that profile. Every other auth type, including `pat`, is never re-ranked.

That leaves no way to say "skip a PAT when an OAuth user profile exists for the same workspace". Example: `DEFAULT` holds a PAT for a workspace that also has a `databricks-cli` profile. `dbx auth token` with no profile returns the PAT, and Databricks Apps ingress rejects PATs with 401, so ambient tooling such as an SSH ProxyCommand fails unless it sets `DATABRICKS_CONFIG_PROFILE`.

Replace the boolean with `preferAuthType`: one auth type or an ordered list of `AuthType` values (`databricks-cli`, `oauth-m2m`, `pat`, `app_obo`, `app_sp`). When the profile was not chosen explicitly, consider the auto-selected profile and every other profile with the same target (`sameTarget`), and use the one whose auth type ranks first in the list. Types not in the list keep their current position after listed ones; ties and multiple matches of the winning type keep the auto-selected profile, as today.

Default: preserve today's behavior exactly unless the change is deliberate. Today is equivalent to "prefer `databricks-cli` over `oauth-m2m`, and leave everything else alone". Decide whether the new default should stay there or become a full order (for example `databricks-cli`, `oauth-m2m`, `pat`); a default that ranks `databricks-cli` above `pat` would change which credential existing users with a PAT `DEFAULT` profile get.

Expose it as `--prefer-auth-type` (repeatable or comma-separated) on `dbx auth` commands, with an environment binding. Keep `preferUserToMachine` / `--no-prefer-user-to-machine` working as a deprecated alias: `false` disables re-ranking. Update the generated Python bindings (graphiti `_generated/node/{auth,model,lakebase}/bindings.py`), which expose `preferUserToMachine`.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 preferAuthType accepts a single AuthType or an ordered list and rejects unknown values
- [x] #2 With no explicit profile, the same-target profile whose auth type ranks first is selected; an explicit --profile or DATABRICKS_CONFIG_PROFILE is never re-ranked
- [x] #3 The default reproduces today's selection unless the task records a deliberate change and its effect on PAT DEFAULT profiles
- [x] #4 preferAuthType [databricks-cli, pat] selects a same-host databricks-cli profile over a PAT DEFAULT profile
- [x] #5 preferUserToMachine and --no-prefer-user-to-machine still work as deprecated aliases, with false disabling re-ranking
- [x] #6 dbx auth commands accept --prefer-auth-type (repeatable or comma-separated) and an environment binding
- [x] #7 Debug logs record the preference order and why a profile won, and tests cover the PAT, M2M, multiple-match, and explicit-profile cases
- [x] #8 Auth proxy ambient host/workspace matching reuses the auth-owned preference order without requiring --profile; explicit pins and unresolved same-type ambiguity remain safe.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Extend the auth-owned preference schema and selection policy with ordered auth types; keep the task-required legacy opt-out alias.
2. Deliberately default ambient profile selection to databricks-cli, oauth-m2m, pat. This changes PAT DEFAULT behavior only when one same-target higher-ranked profile is unambiguous; explicit profiles never re-rank.
3. Reuse that auth-owned selection in auth-fetch to resolve same-host and workspace-id ties, retaining route/static/host pins and fail-closed ambiguity. Add proxy preference configuration without requiring --profile.
4. Add deterministic owner, CLI/environment, and System One forwarding regressions; regenerate package exports, CLI reference, and Python bindings/runtime.
5. Validate affected source/tests and safely probe ambient selection with the local profile metadata; commit and push a scoped checkpoint. Do not restart the user-owned listener or publish a release.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
User extended this task to the auth proxy: its current profile matcher fails before the auth owner can apply ambient preference. Verified same-host candidates contain one databricks-cli profile, one oauth-m2m profile, and two PAT profiles. Task-required deprecated aliases are an explicit compatibility exception to the normal lockstep removal policy.

Implemented the canonical shared auth preference schema, auth-owned target-scoped selector, CLI/environment projection, and auth-proxy tie resolution. Initial focused run passed 138 tests. Generated bindings include single/list preferAuthType fields; shared input-fingerprint-only updates are expected derived output. Verified OpenChamber probe through the existing user-owned :4001 listener returned 200 with blue at 0.998 confidence; no listener/settings changed. Auth and auth-fetch test TypeScript checks passed; CLI test typecheck exposed one new fixture input/output mismatch (fixed) and pre-existing unknown Headers errors in tunnel-jwt-routes.test.ts.

Final verification: 154 focused tests pass across shared-auth, auth, auth-fetch, and both auth CLIs, including real handler forwarding of the System One shape. Auth and auth-fetch source/tests, CLI source, and an isolated tsconfig for the changed CLI tests pass TypeScript checks. The full CLI test project still reports four unrelated TS18046 errors in unchanged tunnel-jwt-routes.test.ts:115-119 (Response.json() is unknown). Targeted ESLint has zero warnings; changed-file Prettier and git diff --check pass. Generated Python bindings and runtime freshness checks pass, and the three affected binding modules parse as Python. docs:check-source and docs:link-check pass (256 pages). Repository slop:review passes with should_fail_build=false.
Live verification on the final source: a temporary loopback proxy with no explicit profile selected FEVM-REGGIE-PIERCE-AWS from the four same-host profiles and returned HTTP 200 for OpenChamber's System One probe, choosing blue with 0.9981778974 confidence. Closed that temporary server normally. The user-owned :4001 process remained unchanged. The screenshot HTTP 400 was not reproduced; the exact tested URL/model were provided in chat. No publication, global CLI replacement, release, or existing-listener restart was performed.
Ownership review: shared-auth owns the serialized single/list preference schema and default order; auth owns ranking through selectPreferredProfile using the existing AuthType/profile summary contracts; auth-fetch retains upstream identity matching and imports the ranking policy rather than duplicating it. Raw profile auth-type inference is reused by selection and listing. Explicit credentials/auth type/profile selections and conflicting account/workspace identities bypass automatic re-ranking or remain fail-closed as appropriate.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Added ordered preferAuthType preferences with repeatable/comma-separated CLI and environment support, retained the required deprecated opt-out, and applied the auth-owned policy to ambient auth-proxy matching. The deliberate default is databricks-cli, oauth-m2m, pat; PAT DEFAULT can now yield to an unambiguous same-target higher-ranked profile. Explicit choices and unresolved identity/auth-type ties remain safe. Regenerated exports, CLI reference, and Python bindings/runtime. Focused tests, targeted type/lint/format checks, documentation and generation gates, structural review, and a live no-profile System One request passed. Full CLI test typecheck retains the unrelated tunnel-jwt-routes Response.json typing errors. Running/global tools were not replaced.
<!-- SECTION:FINAL_SUMMARY:END -->
