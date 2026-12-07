import type { UIMessage } from "ai";
import type { ThreadSummary } from "../react/types.ts";
import { messageTextFromParts } from "./message-text.ts";

// Display formatting for a conversation row, shared by the two surfaces that
// list threads (`ThreadSidebar` and `ThreadTabs`) so a sidebar row and a tab
// never disagree about what an untitled or freshly-updated thread reads as.

/** Title for a thread, falling back to a placeholder when unnamed. */
export function threadTitle(thread: ThreadSummary): string {
  const title = thread.title?.trim();
  return title && title.length > 0 ? title : "New conversation";
}

const plainThreadPreview = (value: string): string =>
  value
    .replace(/!\[([^\]]*)\]\([^)]+\)/gu, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/gu, "$1")
    .replace(/\*\*|__|~~|`/gu, "")
    .replace(/\*([^*]+)\*/gu, "$1")
    .trim()
    .replace(/\s+/gu, " ");

/** Latest useful response text for the selected conversation's secondary line. */
export function threadPreview(messages: readonly UIMessage[], title?: string): string | undefined {
  const normalizedTitle = title ? plainThreadPreview(title).toLocaleLowerCase() : undefined;

  for (const role of ["assistant", "user"] as const) {
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (!message || message.role !== role) continue;
      const text = plainThreadPreview(messageTextFromParts(message.parts));
      if (!text || text.toLocaleLowerCase() === normalizedTitle) continue;
      return text;
    }
  }

  return undefined;
}

/**
 * Render an ISO-8601 timestamp as a compact last-activity hint
 * (`now`, `5m`, `3h`, `2d`, or a locale date for anything older than
 * a week). Invalid input renders nothing.
 */
export function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const diffMs = Date.now() - then;
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d`;
  return new Date(then).toLocaleDateString();
}
