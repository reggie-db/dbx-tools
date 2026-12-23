---
id: doc-116
title: add-rate-limit-model-chains - proposal
type: other
created_date: '2026-12-11T22:44:27Z'
updated_date: '2026-12-23T18:08:39Z'
---
> Imported supporting material for [TASK-2](../../../../../archive/tasks/task-2%20-%20Add-rate-limit-model-chains.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

Ordered profile fallback keeps a request on the same model. If each configured workspace is rate limited for that model, the request still fails or waits; clients must select a weaker model themselves. A named virtual model can preserve the existing profile preference while moving to the next configured model only after profile capacity is unavailable.

## What Changes

- Add a repeatable `--rate-limit-fallback-model <name>:<model>,<model>[,...]` option. For example, `--rate-limit-fallback-model code:gpt-6.1,gpt6,gpt5.6` defines the virtual model `code`. Resolve member names with the existing fuzzy model selector against accessible endpoints; reject invalid names, duplicate virtual names, ambiguous/unavailable members, and collisions with concrete or built-in virtual model IDs.
- Advertise configured chains in OpenAI and Codex model discovery. An exact request for a chain tries its first model on the primary profile, then the other configured profiles. Only if that model remains rate limited does it try the next model, starting again on the primary profile. Ordinary model requests and existing profile fallback retain their behavior.
- Re-resolve routing and map explicit reasoning effort to each chosen model's supported scale without changing the caller's request. Preserve required request features, streaming, cancellation, and the concrete upstream model in the response.
- Cool down each rate-limited workspace/model attempt using upstream retry timing, with the observed 60-second token-window default when no timing is supplied. Once the preferred model becomes eligible, a later virtual-model request can return to it; no request already in progress is moved between models.
- Keep the CLI declaration compact while exposing Zod-owned programmatic rules for profile/model/target cooldown overrides and explicit profile, model, and cooling-wait flow controls. Defaults preserve the profile-first, nonblocking behavior above.
- Add an opt-in, memory-only gateway event feed with a standard server-sent events (SSE) subscription endpoint and an in-process subscriber hook. Emit privacy-bounded request/attempt counts, status, retries, cooldown transitions, and chain movement; retain warning/error logs.
- Add deterministic tests and user documentation for configuration, discovery, routing, cooldown, exhaustion, and subscription behavior.

## Capabilities

### New Capabilities

- `rate-limit-model-chains`: Configured virtual chat models that compose existing per-model profile fallback with ordered model fallback and reasoning adaptation.
- `model-gateway-events`: Optional live, privacy-bounded gateway operations feed for local metrics subscribers without automatic disk persistence.

### Modified Capabilities

None. Model selection still consumes the existing workspace catalogue and retains its ownership boundary.

## Impact

- `@dbx-tools/shared-model-gateway` owns the serialized option and model-list contracts; `@dbx-tools/cli-args` derives the repeatable flag and service arguments from that option.
- `@dbx-tools/appkit-model-gateway` owns virtual-model discovery, routing, profile exhaustion, rate-limit state, response metadata, and event production; `@dbx-tools/appkit` supplies its existing SSE response helpers. `@dbx-tools/model` owns fuzzy selection and reasoning-effort adaptation; no new selection or reasoning library is proposed.
- The foreground/service CLI passes the option through; package READMEs and generated CLI help document usage. No Databricks workspace operation or live service change is required to plan this feature.
