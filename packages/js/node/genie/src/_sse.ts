/** Shared SSE framing and reader cleanup for Genie response streams. */

import { parse } from "@dbx-tools/shared-core";
import { EventSourceParserStream } from "eventsource-parser/stream";

/** Decode SSE JSON data while leaving event validation to the API contract owner. */
export async function* parseSse(stream: ReadableStream<Uint8Array>): AsyncGenerator<unknown> {
  const reader = stream
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream())
    .getReader();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done || value?.data === "[DONE]") break;
      if (value.data) yield parse(value.data);
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
