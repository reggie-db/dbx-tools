import type { SlidesDeck } from "@dbx-tools/shared-slides";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

/** Compact age of a timestamp: "just now", "2 hours ago", "yesterday", or a short date. */
export function formatDeckTime(iso: string, now: number = Date.now()): string {
  const time = Date.parse(iso);
  if (Number.isNaN(time)) return "";
  const age = Math.max(0, now - time);
  if (age < MINUTE) return "just now";
  if (age < HOUR) return relative.format(-Math.floor(age / MINUTE), "minute");
  if (age < DAY) return relative.format(-Math.floor(age / HOUR), "hour");
  if (age < 7 * DAY) return relative.format(-Math.floor(age / DAY), "day");
  return new Date(time).toLocaleDateString("en", { month: "short", day: "numeric" });
}

/** Second line of a deck row: slide count and last-edit age. */
export function formatDeckMeta(deck: SlidesDeck, now: number = Date.now()): string {
  const count = `${deck.slides} ${deck.slides === 1 ? "slide" : "slides"}`;
  const stamp = deck.trashedAt ?? deck.updatedAt;
  const age = stamp ? formatDeckTime(stamp, now) : "";
  if (!age) return count;
  return deck.trashedAt ? `Trashed ${age}` : `${count} \u00b7 ${age}`;
}
