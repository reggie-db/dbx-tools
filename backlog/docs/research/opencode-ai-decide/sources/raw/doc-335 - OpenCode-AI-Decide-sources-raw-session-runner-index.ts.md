---
id: doc-335
title: OpenCode AI Decide - sources/raw/session-runner-index.ts
type: other
created_date: '2026-12-11T22:57:22Z'
updated_date: '2026-12-11T22:57:23Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/raw/session-runner-index.ts`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `7b7bf06e236a9eaffa5a1da657178a4dd2ec9e4504d1f43b8625d4134ba18c2c`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````typescript
export * as SessionRunner from "./index.js"

import type { FileSystem } from "../../filesystem.js"
import type { AIError } from "@opencode/ai/effect"
import { Context, Data, Effect } from "effect"
import { SessionSchema } from "../schema.js"
import type { Promotable, Reach } from "../inbox.js"
import type { AgentNotFoundError, MessageDecodeError, StepFailedError } from "../error.js"
import { SessionRunnerModel } from "./model.js"
import type { Instructions } from "../../instructions/index.js"

export type RunError =
  | AIError
  | SessionRunnerModel.Error
  | MessageDecodeError
  | AgentNotFoundError
  | StepFailedError
  | Instructions.InitializationBlocked
  | FileSystem.DirectoryNotFoundError

/**
 * Where a drain picks up: fresh work, which a forced drain runs a step for even with no input;
 * mid-turn at a step; or between turns after a step, so going idle still runs the idle hook.
 */
export type Position =
  | { readonly _tag: "Fresh"; readonly forced: boolean }
  | { readonly _tag: "Continue"; readonly step: number }
  | { readonly _tag: "BetweenTurns" }

export type DrainResult = Data.TaggedEnum<{
  Complete: {}
  Moved: { readonly at: Position }
  Reloaded: { readonly at: Position }
}>
export const DrainResult = Data.taggedEnum<DrainResult>()

/**
 * How far a boundary reaches into the inbox. A step boundary mid-turn takes steers only. Entry and
 * idle boundaries also take a queued control at the queue head, and a queued prompt there unless
 * the drain only settles steered intent. A continued turn never takes queued prompts.
 */
export const reach = (at: Position, entering: boolean, promotable: Promotable): Reach => {
  if (at._tag === "Continue") return entering ? "control" : "steer"
  return promotable === "steer" ? "control" : "input"
}

/** Runs one local continuation from already-recorded Session history. */
export interface Interface {
  /** Drains eligible durable work, returning transient state when execution must continue at a new Location. */
  readonly drain: (input: {
    readonly sessionID: SessionSchema.ID
    /** Where this drain picks up; defaults to unforced fresh work. */
    readonly at?: Position
    /** "steer" settles the active intent without promoting queued next-turn work. */
    readonly promotable?: Promotable
    /** Why the execution is being interrupted, once it is: `"user"` when someone stopped it. */
    readonly interruption?: () => "user" | "shutdown" | undefined
    /** Records that the drain is about to stop itself deliberately, e.g. because the user declined a tool call. */
    readonly stopReason?: (reason: "user") => Effect.Effect<void>
  }) => Effect.Effect<DrainResult, RunError>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/SessionRunner") {}
````

