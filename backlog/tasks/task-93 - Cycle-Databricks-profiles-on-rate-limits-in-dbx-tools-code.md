---
id: TASK-93
title: Cycle Databricks profiles on rate limits in @dbx-tools/code
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-12T08:51:47Z'
updated_date: '2026-12-12T08:51:59Z'
labels:
  - code
  - rate-limit
dependencies:
  - TASK-89.2
references:
  - packages/js/node/appkit-model-gateway/src/profile-fallback.ts
  - packages/js/node/appkit-model-gateway/src/gateway.ts
  - packages/js/node/code/src/plugin.ts
  - packages/js/node/code/src/config.ts
  - packages/js/cli/dbx-tools/src/code/options.ts
documentation:
  - >-
    backlog/archive/docs/work/changes/add-rate-limit-model-chains/doc-115 -
    add-rate-limit-model-chains-design.md
priority: medium
type: enhancement
ordinal: 35000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
The model gateway already survives HTTP 429 by cycling an ordered list of Databricks profiles for the same model (ProfileFallback in @dbx-tools/appkit-model-gateway: per workspace and model cooldowns, header/body/default retry timing, half-open probes, profile-unavailable failover). dbx code has no equivalent: the plugin authenticates one profile, so a workspace token-per-minute limit on that profile stops OpenCode even when the user has other profiles that could serve the request. OpenCode owns the HTTP call, so the gateway loop cannot be reused as-is; the plugin has to hook the native request path. The OpenCode `http.request` hook can replace the outbound request or supply a response itself, and the `retry` hook only changes delay and veto, so cycling profiles within one request belongs in `http.request`. AI Decide must not change this: Auto picks a model once per user turn and keeps it for the turn, so a 429 on profile 1 retries the same model on profile 2, then 3, rather than re-deciding. Requested sequence: decide -> modelx -> rate limit -> modelx on profile 2.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 dbx code accepts an ordered list of profiles (repeated --profile; first is primary), and the plugin accepts the primary profile plus an ordered fallbackProfiles option with a DATABRICKS_FALLBACK_PROFILES environment variable
- [ ] #2 With more than one profile, a 429 from the selected real model on one profile is retried for the same model on the next eligible profile within the same OpenCode request, in profile order, until a profile answers or every profile is limited
- [ ] #3 Selecting databricks/auto (or any virtual selector) runs AI Decide once, then cycles profiles for the chosen model without a second AI Decide call, and the stored session affinity is unchanged by a profile switch
- [ ] #4 Cooldown state, retry-after header/body/default timing, half-open probing and profile-unavailable failover come from the existing ProfileFallback owner rather than a copy; ProfileFallback is made generic over its profile identity so the plugin passes AuthClient-based profiles without WorkspaceClient adapters
- [ ] #5 When every profile is limited, OpenCode receives a real 429 carrying a retry-after for the earliest recovery so its native retry policy owns the wait; the plugin does not sleep inside the hook
- [ ] #6 Single-profile use is unchanged: no fallback pool, no appkit-model-gateway import, and the existing auth and request validation behavior remain
- [ ] #7 Authentication, validation and other non-429 errors do not fan across profiles except the existing profile-unavailable cases, and request cancellation aborts promptly without marking a profile limited
- [ ] #8 Focused tests cover profile order, same-model replay, AI Decide called once, exhaustion response, cooldown skip on the next request, aborted signal, and single-profile bypass; ProfileFallback tests still pass
- [ ] #9 packages/js/node/code/README.md and dbx code help document multi-profile usage and its limits (AI Decide routing itself uses the primary profile)
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Make ProfileFallback generic over a minimal FallbackProfile identity ({profile?, workspace}); keep ModelGatewayProfile (WorkspaceClient) as the default so the gateway is untouched; restrict createFetch/fetchFor to the WorkspaceClient form. 2. Add fallbackProfiles to CodeConfigSchema (env DATABRICKS_FALLBACK_PROFILES) and a plugin-local profile pool: createAuthClient per fallback profile, built lazily via a dynamic import of @dbx-tools/appkit-model-gateway only when fallbacks are configured. 3. In the http.request hook, when a pool exists, validate as today, replay the request through ProfileFallback.requestAvailable (same model service, profile order, fetchWorkspace per profile with login disabled), and set event.response; on exhaustion return the last real 429 with retry-after from the earliest cooldown. 4. Map repeated dbx code --profile to profile + fallbackProfiles in the launcher environment and CLI options. 5. Tests: generic ProfileFallback type-only change keeps existing suite green; new plugin tests for order, same-model replay, single AI Decide call, exhaustion, cooldown skip, abort, single-profile bypass; CLI option/config tests. 6. README and CLI docs; run projen sync for the new workspace dependencies, typecheck, focused tests.
<!-- SECTION:PLAN:END -->
