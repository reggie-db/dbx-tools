---
updated_date: '2026-12-12T11:20:24Z'
id: decision-2
title: >-
  Split native OpenCode integration into provider, AI Decide, and launcher
  packages
date: '2026-12-12T10:26:38Z'
status: accepted
---
## Context

<!-- SECTION:CONTEXT:BEGIN -->
The released @dbx-tools/code package combines Databricks model discovery and transport, AI Decide selectors, profile fallback, and OpenCode acquisition/configuration. That shape couples reusable OpenCode plugins to the dbx launcher and imports shared model-gateway fallback policy into the provider. The user wants independently installable plugins and expects more plugins such as memory later.
<!-- SECTION:CONTEXT:END -->

## Decision

<!-- SECTION:DECISION:BEGIN -->
Replace @dbx-tools/code with three packages: @dbx-tools/opencode-model-provider is a native @opencode/plugin server plugin that discovers, sorts, authenticates, and invokes Databricks models across one or more profiles; one profile uses databricks/<model>, while multiple profiles use databricks/<dash-cased-profile>/<model>. @dbx-tools/opencode-ai-decide is a separate native plugin that consumes the provider's registered models and recent outcome data and exposes Auto, Prophet, Elite, Jackal, and Grunt selectors. @dbx-tools/opencode owns only compatible OpenCode global installation/update and idempotent config upsert for those plugin packages. Keep reusable AI Decide primitives in @dbx-tools/model where useful, but do not make either OpenCode plugin depend on appkit-model-gateway or a model-gateway runtime. Preserve dbx code as thin command wiring to @dbx-tools/opencode.
<!-- SECTION:DECISION:END -->

## Consequences

<!-- SECTION:CONSEQUENCES:BEGIN -->
Each plugin can be installed and configured independently, future plugins can follow the same packaging pattern, and multi-profile model IDs remain explicit. This is a breaking lockstep package rename with all in-repo callers updated together; no @dbx-tools/code compatibility facade remains.
<!-- SECTION:CONSEQUENCES:END -->

## Alternatives

<!-- SECTION:ALTERNATIVES:BEGIN -->
Keep the combined @dbx-tools/code plugin; move only the launcher as TASK-90.5 proposed; or retain ProfileFallback from appkit-model-gateway. These retain the ownership coupling the new design removes.
<!-- SECTION:ALTERNATIVES:END -->

