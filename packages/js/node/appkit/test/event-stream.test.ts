import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, it } from "node:test";

import {
  openEventStream,
  responseAbortSignal,
  writeEvent,
  type EventStreamResponse,
} from "../src/event-stream.ts";

class TestResponse extends EventEmitter implements EventStreamResponse {
  readonly headers = new Map<string, string>();
  readonly writes: string[] = [];
  flushed = false;

  setHeader(name: string, value: string): void {
    this.headers.set(name, value);
  }

  flushHeaders(): void {
    this.flushed = true;
  }

  write(chunk: string): boolean {
    this.writes.push(chunk);
    return true;
  }
}

describe("event stream responses", () => {
  it("opens a non-buffered event stream and aborts when the response closes", () => {
    const response = new TestResponse();
    const signal = openEventStream(response);

    assert.deepEqual(Object.fromEntries(response.headers), {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    assert.equal(response.flushed, true);
    assert.equal(signal.aborted, false);

    response.emit("close");
    assert.equal(signal.aborted, true);
  });

  it("writes named JSON events and raw multiline data", () => {
    const response = new TestResponse();

    writeEvent(response, { event: "progress", data: { complete: 2 } });
    writeEvent(response, { data: "first\nsecond", raw: true });

    assert.deepEqual(response.writes, [
      'event: progress\ndata: {"complete":2}\n\n',
      "data: first\ndata: second\n\n",
    ]);
  });

  it("returns an already-aborted signal for a closed response", () => {
    const response = new TestResponse() as TestResponse & { closed: boolean };
    response.closed = true;
    assert.equal(responseAbortSignal(response).aborted, true);
  });
});
