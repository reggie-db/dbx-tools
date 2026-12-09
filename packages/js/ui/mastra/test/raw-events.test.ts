import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { UIMessage, UIMessageChunk } from "ai";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useChatStream } from "../src/react/chat-stream.ts";
import { exportRawTurnEvents } from "../src/support/export.ts";
import { createThreadSession, type ThreadSession } from "../src/support/thread-sessions.ts";

describe("raw turn events", () => {
  it("captures wire chunks, including transient data, with exact turn and thread isolation", async () => {
    const sessions = new Map<string, ThreadSession>();
    const getSession = (id: string) => {
      let session = sessions.get(id);
      if (!session) {
        session = createThreadSession();
        sessions.set(id, session);
      }
      return session;
    };
    let processStream!: ReturnType<typeof useChatStream>;
    function Harness() {
      processStream = useChatStream({
        getSession,
        updateSession: (id, update) => {
          sessions.set(id, update(getSession(id)));
        },
        writeMessages: (id, messages) => {
          getSession(id).messages = messages;
        },
      });
      return null;
    }
    renderToStaticMarkup(createElement(Harness));
    const run = async (thread: string, turn: string, chunks: UIMessageChunk[]) => {
      await processStream(
        thread,
        {
          headers: new Headers(),
          stream: new ReadableStream({
            start(controller) {
              for (const chunk of chunks) controller.enqueue(chunk);
              controller.close();
            },
          }),
        },
        turn,
        { current: null },
        new AbortController().signal,
        "2026-12-08T00:00:00.000Z",
      );
    };
    const chunks: UIMessageChunk[] = [
      { type: "start", messageId: "first" },
      { type: "data-native-event", data: { useful: true }, transient: true },
      { type: "text-start", id: "text" },
      { type: "text-delta", id: "text", delta: "Answer" },
      { type: "text-end", id: "text" },
      { type: "finish", finishReason: "stop" },
    ];
    await run("alpha", "first", chunks);
    const other: UIMessageChunk[] = [
      { type: "start", messageId: "second" },
      { type: "finish", finishReason: "stop" },
    ];
    await run("alpha", "second", other);
    await run("beta", "first", other);
    assert.deepEqual(getSession("alpha").rawEventsByMessage.first, chunks);
    assert.deepEqual(getSession("alpha").rawEventsByMessage.second, other);
    assert.deepEqual(getSession("beta").rawEventsByMessage.first, other);
    // Approval continuations append to the same turn; a full durable replay
    // resets its buffer first, replacing rather than duplicating old events.
    await run("alpha", "first", other);
    assert.deepEqual(getSession("alpha").rawEventsByMessage.first, [...chunks, ...other]);
    getSession("alpha").rawEventsByMessage.first = [];
    await run("alpha", "first", chunks);
    assert.deepEqual(getSession("alpha").rawEventsByMessage.first, chunks);
  });

  it("downloads the user input and complete event array with a JSON filename and MIME type", async () => {
    const originalDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
    const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    let captured: Blob | undefined;
    let clicked = false;
    const anchor = {
      href: "",
      download: "",
      click() {
        clicked = true;
      },
      remove() {},
    };
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: { createElement: () => anchor, body: { appendChild() {} } },
    });
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { setTimeout: (callback: () => void) => callback() },
    });
    URL.createObjectURL = (blob) => {
      if (!(blob instanceof Blob)) throw new Error("Expected a JSON blob.");
      captured = blob;
      return "blob:raw-events";
    };
    URL.revokeObjectURL = () => {};
    try {
      const events: UIMessageChunk[] = [
        { type: "start", messageId: "turn-1" },
        { type: "error", errorText: "native failure" },
      ];
      const userInput: UIMessage = {
        id: "user-1",
        role: "user",
        parts: [
          { type: "text", text: "List my decks" },
          { type: "file", mediaType: "application/pdf", url: "https://example.test/input.pdf" },
        ],
      };
      exportRawTurnEvents("turn/1", userInput, events);
      assert.equal(clicked, true);
      assert.equal(anchor.download, "turn-turn-1-events.json");
      assert.equal(captured?.type, "application/json;charset=utf-8");
      assert.deepEqual(JSON.parse(await captured!.text()), { userInput, events });
    } finally {
      if (originalDocument) Object.defineProperty(globalThis, "document", originalDocument);
      else Reflect.deleteProperty(globalThis, "document");
      if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
      else Reflect.deleteProperty(globalThis, "window");
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
    }
  });
});
