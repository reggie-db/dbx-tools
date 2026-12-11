---
id: doc-212
title: 2026-12-07-restore-chat-diagnostics-and-trace-integrity - release-notes
type: other
created_date: '2026-12-11T22:45:37Z'
updated_date: '2026-12-11T22:58:59Z'
---
> Imported supporting material for [TASK-18](../../../../tasks/task-18%20-%202026-12-07-restore-chat-diagnostics-and-trace-integrity.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Chat diagnostics and trace integrity

- Direct Genie conversations offer an exact conversation link only after an
  OBO manager-capability check. Denied or unavailable checks leave chat usable
  without a diagnostic action.
- Mastra messages retain their server-created MLflow trace identity in memory,
  restoring per-trace links and feedback after history reload. Genie tools do
  not change a Mastra conversation's diagnostic owner.
- Diagnostic actions are independent of feedback controls. Authorization
  discovery, trace promotion, and request-scoped promotion discovery do not
  delay chat streaming or terminal completion.
- Explicit Unity Catalog trace destinations require `catalog.schema.prefix`.
  Partial or invalid explicit settings disable promotion with one actionable
  warning; independently configured OTLP export remains available.
- Trace previews exclude raw structured/tool envelopes. Promotion concurrency
  and requests are bounded, with no response-body or transport-error logging.

## Release readiness

Draft only. See `evidence.md` for focused checks, the cold/warm Phoenix
comparison, and durable history verification. Broad validation failures and
the remaining authorized manager/non-manager browser smoke gate must be
resolved before a separately authorized release. Consumer configuration and
deployment remain separate follow-up work.
