---
id: doc-211
title: 2026-12-07-restore-chat-diagnostics-and-trace-integrity - proposal
type: other
created_date: '2026-12-11T22:45:37Z'
updated_date: '2026-12-11T22:58:58Z'
---
> Imported supporting material for [TASK-18](../../../../tasks/task-18%20-%202026-12-07-restore-chat-diagnostics-and-trace-integrity.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Proposal

## Why

Chat diagnostics no longer behave consistently across live and reloaded conversations: direct Genie turns expose an MLflow-oriented action instead of the Genie-owned conversation, historical Mastra turns lose their per-message trace link, and a consumer can silently export spans without the MLflow trace information needed for useful debugging. The correction must restore the right destination and trace metadata without putting permission checks, enrichment writes, or exporter flushes on the user-visible chat path.

## What Changes

- Route the assistant debug action by conversation owner: direct Genie-only chats open the matching conversation in the Databricks Genie history explorer, while Mastra-backed chats open the matching MLflow trace.
- Show the Genie history action only when the signed-in user can be confirmed as a manager of the configured Genie space; permission lookup failures or non-manager access produce no link and do not affect chat.
- Preserve the diagnostic identity needed by reloaded history so completed Mastra messages recover their original trace link and direct Genie messages recover their conversation link.
- Restore or repair MLflow trace promotion only where regression evidence shows current simplification removed required request, response, session, user, model, Genie, or authentication metadata.
- Validate fully qualified Unity Catalog trace destinations early and emit actionable diagnostics instead of silently accepting a prefix that cannot promote trace information.
- Add regression and latency verification that compares cold and warm multi-turn chats and proves diagnostics never delay first visible output, visible completion, terminal stream delivery, or the next turn.

## Capabilities

### New Capabilities

- `chat-diagnostic-navigation`: Defines permission-aware, owner-specific diagnostic links for live and historical Mastra and direct Genie conversations.
- `chat-trace-observability`: Defines durable trace identity, MLflow trace enrichment, configuration validation, and non-blocking latency requirements for chat telemetry.

### Modified Capabilities

None.

## Impact

- **UI owner:** `@dbx-tools/ui-mastra` assistant footer actions, history hydration, and direct Genie client state.
- **Runtime owner:** `@dbx-tools/appkit-mastra` direct Genie routes, per-viewer capability checks, stream trace identity, MLflow promotion, and trace configuration validation.
- **Shared contracts:** `@dbx-tools/shared-mastra` browser-safe schemas for diagnostic destinations and persisted message metadata.
- **Databricks APIs:** Genie Agent conversation APIs under the signed-in user's OBO identity, including a manager capability probe that uses the existing Genie API scope, plus MLflow experiment and Unity Catalog trace APIs.
- **Consumers:** Applications using `MastraChat`, especially direct Genie deployments and deployments that reload Mastra memory history.
- **Compatibility:** Existing chat, feedback, export, visualization, and conversation behavior remains unchanged when no diagnostic destination is authorized or configured. No synchronous permission or MLflow write is added to the stream critical path.
