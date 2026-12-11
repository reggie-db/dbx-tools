---
id: doc-295
title: OpenCode AI Decide - index.md
type: other
created_date: '2026-12-11T22:56:30Z'
updated_date: '2026-12-11T22:56:30Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/index.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `4f3b623a386d193a9b8dbc5470b64fd87470890396a72208f0da2f5ce3cf1021`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
---
topic: opencode-databricks-routing
status: active
updated: 2026-12-11
superseded-by:
---

# OpenCode Databricks routing

## Question
Can native OpenCode route a single Databricks Unified Responses provider across model families without losing tools, history, compaction, subagents, or measurable usage?

## Current answer
The standalone OpenCode 2.4.5 plugin now runs proprietary GPT and Claude through one Databricks Unified Responses provider, with catalog-backed AI Decide policies, native tools, mixed-family history, independent child routing and portable summary compaction. Confidence is high for the recorded smoke paths and limited for general task quality, savings, cache warming, full MCP compatibility and failure recovery; this is ready for isolated testing, not acceptance-complete.

## Scope correction
The latest direction is an OpenCode-only integration. Do not add Paseo hooks, transport, UI, or provider implementations. Leave native Codex and Claude configuration unchanged. Do not launch any app.

## Pages
- [User handoff, saved verbatim](user-handoff.md)
- [Prior experiment findings and migration boundary](prior-findings.md)
- [Compatibility matrix](compatibility.md)
- [Measured procedures, successes and failures](sources/live-measurements.md)
- [Plan](plan.md)
- [Hypotheses](hypotheses.md)
- [Evidence matrix](evidence-matrix.md)
- [Counter-evidence](counter-evidence.md)
- [Synthesis](synthesis.md)
- [Refresh targets](refresh-targets.md)
- [Log](log.md)

## Informs
The [standalone package README](../../../.scratch/ai-decide-chat/opencode/README.md)
owns current installation/configuration behavior. The saved handoff remains the
full acceptance checklist. No personal-memory or shared-skill changes are made.
````

