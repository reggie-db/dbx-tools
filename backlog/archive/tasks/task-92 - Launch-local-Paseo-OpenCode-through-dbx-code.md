---
id: TASK-92
title: Launch local Paseo OpenCode through dbx code
status: Done
assignee:
  - '@codex'
created_date: '2026-12-12T08:09:41Z'
updated_date: '2026-12-14T17:20:45Z'
labels:
  - infrastructure
dependencies: []
references:
  - /Users/reggie.pierce/.lakebrain-client/config.json
  - packages/js/cli/dbx-tools/src/code/cli.ts
  - packages/js/cli/dbx-tools/src/code/runtime.ts
type: task
ordinal: 34000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Fresh December 12 request to make the existing local Lakebrain Paseo host launch OpenCode through the installed dbx code command, analogous to its Claude/vibe launch setup. This is an operational host-configuration task, distinct from the broader downstream initiative TASK-89.4 that was closed concurrently by user direction. No release, deployment, daemon restart, custom transport, new wrapper, or source dependency change is required.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The existing local host exposes native OpenCode through the installed dbx code launcher with its explicitly configured Databricks profile.
- [x] #2 Native Paseo discovery verifies OpenCode availability, Build/Plan modes, Databricks models, and the five AI Decide selectors without a duplicated model list.
- [x] #3 The configuration write preserves every other setting and the original supervisor and daemon remain running without restart.
- [x] #4 The final launch command, runtime validation results, and any untested UI behavior are recorded.
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [x] #1 Acceptance criteria verified with recorded evidence.
- [x] #2 Affected current documentation updated.
- [x] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
1. Reuse installed @getpaseo/server and protocol 0.20.1 native provider command/env settings and installed @dbx-tools/cli 0.11.61.
2. Set native OpenCode launch command to absolute dbx code with installed client profile, --no-standalone, and -- forwarding.
3. Apply native config reload, verify live provider/model discovery, run an archived read-only native CLI turn, and compare config and daemon identities.
4. Save operational evidence and commit/push only this task record.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
The existing host home is /Users/reggie.pierce/.lakebrain-client. Installed service settings resolve profile FEVM-REGGIE-PIERCE-AWS with no alternate config file. The actual selectable name remains OpenCode with its native icon. Configuration uses native ProviderOverrideSchema and the installed Paseo CLI config setter. No Lakebrain source file or dbx-tools runtime was changed.

Live result (December 12, 2026): native provider OpenCode is Enabled / available and exposes Build and Plan modes. Native model discovery returns workspace models and Auto · AI Decide, Prophet · Maximum, Elite · Advanced, Jackal · Fast, and Grunt · Economy directly from OpenCode.

Persisted command: /Users/reggie.pierce/.bun/bin/dbx code --profile FEVM-REGGIE-PIERCE-AWS --no-standalone -- . Native Paseo appends serve --hostname 127.0.0.1 --port 0. The provider env sets DATABRICKS_CONFIG_PROFILE to the same profile so Paseo owns the configured runtime instead of discovering an unrelated background OpenCode server. The initial default standalone flag failed because OpenCode serve rejects --standalone; --no-standalone resolves this while Paseo owns the private server.

Validation: dbx code --profile FEVM-REGGIE-PIERCE-AWS -- --version returned opencode v2.4.5. A native run --archived --agent plan --model databricks/auto --format json turn in /private/tmp returned exactly DBX_CODE_OK with no tool calls and exited 0. No Paseo test agent was created. Native process inspection confirms the actual daemon child runs the configured dbx code command and then pinned OpenCode serve.

Both native config writes asserted deep equality for every setting except the intended OpenCode entry immediately after writing. Later independent changes disabled Claude, Codex and Pi; these concurrent changes were not reverted. Final validation confirms the OpenCode command remains correct and original supervisor PID 48786 and daemon PID 48792 still have their original December 12 02:59:29 EST start times. The supported reload reported no restart-required paths.

Access: choose the existing Lakebrain local host and provider OpenCode; select a discovered model or AI Decide selector. Logs: /Users/reggie.pierce/.lakebrain-client/daemon.log and /Users/reggie.pierce/.local/share/opencode/log/opencode.log. This uses the native OpenCode icon; no custom icon or model list is introduced. The live provider API and archived native inference were checked; browser selection and a new Paseo chat/timeline were not exercised. This is host-local configuration, not a new source default or deployment. The private pre-change rollback snapshot is /private/tmp/paseo-dbx-code-before.json; it must not be committed or wholesale-restored over concurrent settings.

December 14, 2026 follow-up after the dbx opencode rename and 0.11.66 release: configured the current desktop-managed local Paseo home /Users/reggie.pierce/.paseo, not the historical .lakebrain-client host. The native OpenCode provider command is /Users/reggie.pierce/.bun/bin/dbx opencode --profile E2-DOGFOOD-DBX-TOOLS-MODEL-GATEWAY --profile FEVM-REGGIE-PIERCE-AWS-MODEL-GATEWAY --no-standalone --. Provider env selects E2-DOGFOOD-DBX-TOOLS-MODEL-GATEWAY. Applied with native reload, without restarting the daemon; unrelated restart-required plugin settings were left alone. Existing host settings were preserved.

Live provider diagnostic reports Ready, OpenCode 2.4.5, the exact renamed launcher and 155 models. Native Paseo model discovery includes 38 E2 profile-scoped models, 29 FEVM profile-scoped models and all five selectors, while retaining native/configured models. Global OpenCode loads the published @dbx-tools/opencode-model-provider and @dbx-tools/opencode-ai-decide 0.11.66 packages with both profiles, E2 first.

The retained native Databricks models require their own native provider configuration in addition to profile-discovered plugin models. Configured the native Responses provider against E2 Unity Gateway, derived 75 native modelID aliases through the owning modelServiceName function, imported the selected E2 credential through native auth import stdin, and added the nonsecret x-databricks-workspace-id header supplied by the existing auth owner. Missing that workspace-routing header had redirected native requests to login despite a valid Authorization header. No tokens were printed, committed or passed in command arguments, and no temporary diagnostic plugin remains in global config.

Real archived, no-tool prompts succeeded through dbx opencode with a scoped model and with databricks/auto, both returning OPENCODE_GATEWAY_OK; a separate bare global opencode databricks/auto prompt returned OPENCODE_GLOBAL_OK. Both completed with stop. Evidence is saved under /private/tmp/dbx-opencode-gateway-direct.jsonl, /private/tmp/dbx-opencode-gateway-auto-verified.jsonl, /private/tmp/dbx-opencode-global-auto-verified.jsonl, /private/tmp/dbx-opencode-paseo-final-diagnostic.json and /private/tmp/dbx-opencode-paseo-final-models.json. This verifies provider discovery and native inference; no new Paseo chat or browser/mobile interaction was exercised. Local configuration and credential stores remain outside Git.
<!-- SECTION:NOTES:END -->

## Final Summary

<!-- SECTION:FINAL_SUMMARY:BEGIN -->
Enabled the existing local Paseo OpenCode provider through installed dbx code with explicit Databricks profile and native argument forwarding. Verified native availability, Build/Plan modes, workspace models, all five AI Decide selectors, and an archived read-only Auto inference returning DBX_CODE_OK. Applied without restart; original daemon and supervisor remain alive. No runtime source changes or release/deployment were needed. Browser selection and a new Paseo chat/timeline were not tested.
<!-- SECTION:FINAL_SUMMARY:END -->
