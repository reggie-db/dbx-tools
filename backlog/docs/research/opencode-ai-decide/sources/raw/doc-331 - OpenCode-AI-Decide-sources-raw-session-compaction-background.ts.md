---
id: doc-331
title: OpenCode AI Decide - sources/raw/session-compaction-background.ts
type: other
created_date: '2026-12-11T22:57:16Z'
updated_date: '2026-12-11T22:57:16Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/raw/session-compaction-background.ts`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `571889645708e09f0e51d93411582c3b8e49d085b95199350a6ff830a8d6b6d7`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````typescript
export * as SessionCompactionBackground from "./compaction-background.js"

import { Effect, Option, Schema } from "effect"
import type { Job } from "../job.js"
import { OutstandingItem } from "../job/recovery.js"
import type { SessionMessage } from "./message.js"
import type { SessionSchema } from "./schema.js"
import { SubagentCompletion } from "./subagent-completion.js"

/** The most running jobs one checkpoint lists. The rest still report back when they finish. */
export const MAX = 20
/** A shell command is cut to this many characters. The list goes into the durable compaction event. */
export const MAX_COMMAND_CHARS = 200

const decode = Schema.decodeUnknownOption(Schema.Array(OutstandingItem))

/**
 * The session's own running background jobs for compaction metadata. Subagents are listed by
 * `SessionCompactionSubagents`, and work running in a subagent belongs to that subagent.
 */
export const collect = (jobs: Pick<Job.Interface, "runningBackground">, sessionID: SessionSchema.ID) =>
  jobs.runningBackground.pipe(
    Effect.map((running) =>
      running
        .flatMap((recovery): OutstandingItem[] => {
          if (recovery.kind === "subagent" || recovery.sessionID !== sessionID) return []
          if (recovery.kind === "shell")
            return [
              {
                ...recovery,
                command: SubagentCompletion.truncate(SubagentCompletion.clean(recovery.command), MAX_COMMAND_CHARS),
              },
            ]
          if (recovery.kind === "video") return [{ kind: "video", sessionID: recovery.sessionID, path: recovery.path }]
          return [recovery]
        })
        .slice(0, MAX),
    ),
  )

/** Explains the `<background-work>` block. The tag holds only the list, so this goes beside it. */
export const NOTE =
  "<background-work> lists this session's background jobs that were running when this checkpoint was written; each sends a <background-result> when it finishes."

/** Renders the `<background-work>` checkpoint block, or an empty string when nothing was running. */
export const format = (message: SessionMessage.CompactionCompleted) => {
  const items = Option.getOrElse(decode(message.metadata?.background), () => [])
  if (items.length === 0) return ""
  return [
    "<background-work>",
    // Every item ran in the compacting session, so no line names its session.
    ...items.map((item) => SubagentCompletion.line(item, item.sessionID)),
    "</background-work>",
  ].join("\n")
}
````

