---
id: doc-39
title: Preserve explicitly closed Mastra thread tabs
type: other
created_date: '2026-12-11T22:43:33Z'
updated_date: '2026-12-11T22:58:18Z'
---
> Imported supporting material for [TASK-57](../../../../tasks/task-57%20-%20Preserve-explicitly-closed-Mastra-thread-tabs.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Preserve explicitly closed Mastra thread tabs

Date: 2026-10-08

Status: Complete

Archived: October 29, 2026

## Outcome

The top thread layout now seeds recent conversations only during its initial
reconciliation. Later reconciliations pass `seed: false`, so an explicitly
empty tab strip remains empty until a new active conversation is created.
Closing the final active tab starts one new conversation, and pure helper tests
cover initial seeding, explicit emptiness, new active threads, deletion,
closing, and successor selection.

## Problem

`@dbx-tools/ui-mastra` reseeds the top thread strip from recent history whenever
the open-tab array becomes empty. A user who closes every active tab sees old
conversation tabs immediately reappear.

The issue is in `syncThreadTabs()`:

```ts
if (next.length === 0) {
  next = threads.slice(0, seedMax).map((thread) => thread.id);
}
```

The function cannot distinguish the initial unseeded state from an explicitly
empty state created by the user.

## Expected behavior

- Seed recent conversations only when the thread layout initializes.
- Closing a tab keeps that conversation in history without reopening it.
- Closing the final active tab starts one fresh conversation.
- Loading or refreshing the thread list does not resurrect explicitly closed
  tabs during the current mounted session.
- A full remount may seed recent conversations again, preserving the documented
  session-scoped behavior.

## Implementation

Represent uninitialized tabs separately from an initialized empty list in
`chat-thread-layout.tsx`, for example with `string[] | null`.

1. Seed from recent threads only while state is `null`.
2. Reconcile initialized arrays by removing deleted thread IDs and adding the
   active thread, without seeding because the array is empty.
3. Keep `closeThreadTab()` and `nextActiveThreadTab()` pure.
4. When the final active tab closes, call `onNewThread()` and allow only that
   new active thread to enter the strip.

Update `syncThreadTabs()` to receive an explicit initialization or seeding
decision instead of inferring it from `openIds.length`.

## Tests

Add coverage for:

- initial state seeds at most `THREAD_TAB_SEED_MAX` recent conversations;
- an explicitly empty initialized list remains empty;
- closing all inactive tabs does not reopen them;
- closing the final active tab opens only the fresh conversation;
- thread refresh and pagination do not resurrect closed tabs;
- deleting an open thread still removes it from the strip.

## Consumer workaround

Until a release includes this change, applications can use a fixed left or
right conversation drawer instead of top or automatic tab placement.
