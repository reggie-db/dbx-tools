/**
 * Server-sent event response lifecycle helpers for AppKit routes.
 *
 * @module
 */

/** Minimal Node response surface required for disconnect cancellation. */
export interface ResponseCloseSource {
  readonly closed?: boolean;
  readonly destroyed?: boolean;
  on?(event: "close", listener: () => void): unknown;
  once?(event: "close", listener: () => void): unknown;
}

/** Minimal Node response surface required for server-sent events. */
export interface EventStreamResponse extends ResponseCloseSource {
  setHeader(name: string, value: string): unknown;
  flushHeaders?(): void;
  write(chunk: string): unknown;
}

/** One server-sent event frame. */
export interface EventStreamEvent {
  /** Event payload. JSON-serialized unless `raw` is true. */
  readonly data: unknown;
  /** Optional SSE event name. */
  readonly event?: string;
  /** Write string data as-is instead of JSON-serializing it. */
  readonly raw?: boolean;
}

/** Convert a response close into an abort signal for downstream work. */
export function responseAbortSignal(response: ResponseCloseSource): AbortSignal {
  const controller = new AbortController();
  if (response.closed || response.destroyed) {
    controller.abort();
  } else if (response.once) {
    response.once("close", () => controller.abort());
  } else {
    response.on?.("close", () => controller.abort());
  }
  return controller.signal;
}

/** Open a server-sent event response and return its disconnect signal. */
export function openEventStream(response: EventStreamResponse): AbortSignal {
  response.setHeader("content-type", "text/event-stream; charset=utf-8");
  response.setHeader("cache-control", "no-cache, no-transform");
  response.setHeader("connection", "keep-alive");
  response.setHeader("x-accel-buffering", "no");
  response.flushHeaders?.();
  return responseAbortSignal(response);
}

/** Write one named or data-only server-sent event frame. */
export function writeEvent(response: EventStreamResponse, event: EventStreamEvent): void {
  const data = event.raw ? String(event.data) : (JSON.stringify(event.data) ?? "null");
  const lines = data.split(/\r?\n/).map((line) => `data: ${line}\n`);
  response.write(`${event.event ? `event: ${event.event}\n` : ""}${lines.join("")}\n`);
}
