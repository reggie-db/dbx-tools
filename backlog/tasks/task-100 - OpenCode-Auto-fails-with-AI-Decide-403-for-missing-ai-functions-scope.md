---
id: TASK-100
title: OpenCode Auto fails with AI Decide 403 for missing ai-functions scope
status: Backlog
assignee: []
created_date: '2026-12-13T23:24:38Z'
updated_date: '2026-12-23T18:06:14Z'
labels:
  - backend
  - infrastructure
dependencies: []
references:
  - packages/js/node/opencode-ai-decide/README.md
  - packages/js/node/opencode-model-provider/README.md
  - >-
    /Users/reggie.pierce/.paseo/paseo-attachments/08cf9258814404aa3bbc9682f1b83549252c810224617d8e454856ff1f8a5d8a.png
priority: high
type: bug
ordinal: 40000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Reported December 13, 2026 in Paseo while using the dbx-tools-backed OpenCode provider. After switching the conversation from Codex to OpenCode, the composer showed Auto / AI Decide. Submitting the message "Test" failed with a system error rather than executing the request. The same missing-scope error also occurred on the earlier request to install Paseo Workflows.

Observed error from the supplied mobile screenshot:
```text
[System Error] Databricks AI Decide failed with HTTP 403:
{"error_code":403,"message":"Provided access token does not have required scopes: ai-functions [ReqId: 9e458332-2165-4dc0-aa45-37570fe3367c]"}
```
Earlier occurrence in the same conversation: ReqId 90367a63-70e9-4821-95df-b0badb4a4c27.

Reproduction: open the Paseo conversation, switch from Codex to OpenCode, select Auto / AI Decide, and submit a minimal prompt such as "Test". Capture the selected Databricks profile, credential kind and requested/granted scopes without recording token values. The screenshot establishes the upstream 403 and missing scope; the exact credential-selection or token-acquisition cause has not been diagnosed.

This blocks OpenCode Auto routing before the requested work can proceed. Keep the report distinct from the Gmail workflow agent failure, where GPT-5.4 Nano rejects Codex tool_search; that is a separate issue. Related ownership: @dbx-tools/opencode-ai-decide, @dbx-tools/opencode-model-provider and the shared auth/AI Decide owners. TASK-98 tracks a separate active OpenCode profile/model-discovery problem; preserve its in-progress work.

Scope of this request is backlog capture only, not implementation, credential changes, release or deployment.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [ ] #1 OpenCode Auto / AI Decide completes a minimal prompt through the native dbx-tools/Paseo launch path when the intended configured identity is authorized for AI Decide.
- [ ] #2 The credential and profile boundary responsible for the missing ai-functions scope is identified and corrected using the existing auth owners, without silently changing identity or bypassing authorization.
- [ ] #3 An unavailable required scope produces an actionable, redacted diagnostic that identifies the authorization requirement and retains upstream status and request ID; the request is not reported as successful.
- [ ] #4 Deterministic regression coverage includes the missing-scope 403, authorized routing, and unchanged direct-model behavior; live validation records the actual selected profile and result without credentials.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
December 14, 2026 operational verification: the user added ai-functions authorization to both E2-DOGFOOD-DBX-TOOLS-MODEL-GATEWAY and FEVM-REGGIE-PIERCE-AWS-MODEL-GATEWAY. Direct AI Decide v2 calls through the existing auth/model owners authorize successfully with each profile. The configured Paseo/global OpenCode paths now use these explicit gateway profiles, E2 first, rather than silently switching to another identity.

Archived real dbx opencode prompts using databricks/auto and an E2 profile-scoped direct model return OPENCODE_GATEWAY_OK. Bare global opencode Auto returns OPENCODE_GLOBAL_OK. Retained native model inference additionally required native Responses/Unity Gateway routing and the nonsecret workspace-routing header; see TASK-92 for the verified operational configuration and evidence paths. Credentials were supplied through native auth import stdin and were not written into repository files.

The observed scope failure is no longer reproduced with either updated credential, but this operational correction does not prove the actionable missing-scope diagnostic or deterministic regression criteria. Keep this task open for those unverified software criteria; no new Paseo chat/mobile acceptance is claimed.

Operational note: User resolved the token scope by adding ai-functions to both explicit gateway profiles (E2-DOGFOOD-DBX-TOOLS-MODEL-GATEWAY and FEVM-REGGIE-PIERCE-AWS-MODEL-GATEWAY). AI Decide v2 authorizes and executes with both. Software acceptance criteria (actionable redacted diagnostics on missing scope, deterministic regression coverage) remain open.

December 23, 2026 backlog review: found no handling or test for a missing ai-functions scope in the model or opencode-ai-decide packages. Next step: add the redacted diagnostic and regression test in criteria 3 and 4.
<!-- SECTION:NOTES:END -->
