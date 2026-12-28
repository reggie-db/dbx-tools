import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { _resetConfigCache } from "@databricks/appkit-ui/js";
import { MODEL_ROUTE_PART_TYPE, TURN_REPLAY_PART_TYPE } from "@dbx-tools/shared-mastra";
import type { UIMessage, UIMessageChunk } from "ai";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { useChatStream } from "../src/react/chat-stream.ts";
import { ChatView } from "../src/react/chat-view.tsx";
import { useMastraChat } from "../src/react/mastra-chat.tsx";
import { exportRawTurnEvents, readRawTurnEvents } from "../src/support/export.ts";
import { MastraPluginClient } from "../src/support/mastra-client.ts";
import {
  createThreadSession,
  rawEventsTurn,
  type ThreadSession,
} from "../src/support/thread-sessions.ts";

describe("raw turn events", () => {
  it("projects stream messages without retaining raw event collectors", async () => {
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
    assert.equal("rawEventsByMessage" in getSession("alpha"), false);
    assert.equal("rawEventsByMessage" in getSession("beta"), false);
    assert.deepEqual(
      getSession("alpha").messages.map((message) => message.id),
      ["first", "second"],
    );
    assert.deepEqual(
      getSession("beta").messages.map((message) => message.id),
      ["first"],
    );
  });

  it("resolves later assistant segments and failed turns to their original user input", () => {
    const session = createThreadSession();
    const user: UIMessage = {
      id: "user",
      role: "user",
      parts: [{ type: "text", text: "List decks" }],
    };
    const first: UIMessage = {
      id: "first",
      role: "assistant",
      parts: [
        {
          type: MODEL_ROUTE_PART_TYPE,
          data: { runId: "run", model: "selected", selection: "explicit" },
        },
      ],
    };
    const second: UIMessage = {
      id: "second",
      role: "assistant",
      parts: [{ type: "text", text: "Done" }],
    };
    const nextUser: UIMessage = {
      id: "next-user",
      role: "user",
      parts: [{ type: "text", text: "Fail now" }],
    };
    session.messages = [user, first, second, nextUser];
    session.runs.failed = { assistantId: "not-rendered", userMessageId: nextUser.id };
    assert.deepEqual(rawEventsTurn(session, second), {
      runId: "run",
      messageId: "first",
      userInput: user,
    });
    assert.deepEqual(rawEventsTurn(session), {
      runId: "failed",
      messageId: "not-rendered",
      userInput: nextUser,
    });
    assert.equal(rawEventsTurn(createThreadSession()), undefined);
  });

  it("recovers an interrupted run when native memory contains only accepted user input", () => {
    const session = createThreadSession();
    const user: UIMessage = {
      id: "user",
      role: "user",
      parts: [
        { type: "text", text: "List decks" },
        {
          type: MODEL_ROUTE_PART_TYPE,
          data: { runId: "interrupted-run", model: "selected", selection: "explicit" },
        },
      ],
    };
    session.messages = [user];
    assert.deepEqual(rawEventsTurn(session), {
      runId: "interrupted-run",
      messageId: "user",
      userInput: user,
    });
    const activity: UIMessage = { id: "activity", role: "assistant", parts: [] };
    session.messages.push(activity);
    assert.deepEqual(rawEventsTurn(session, activity), {
      runId: "interrupted-run",
      messageId: "activity",
      userInput: user,
    });
  });

  it("exports terminal failures and partial native replay but rejects empty logs", async () => {
    const stream = (events: UIMessageChunk[]) =>
      new ReadableStream<UIMessageChunk>({
        start(controller) {
          for (const event of events) controller.enqueue(event);
          controller.close();
        },
      });
    const failure: UIMessageChunk[] = [{ type: "error", errorText: "failed before message start" }];
    assert.deepEqual(await readRawTurnEvents(stream(failure)), failure);
    const completed: UIMessageChunk[] = [
      { type: "data-any", data: { transient: true }, transient: true },
      { type: "finish" },
    ];
    assert.deepEqual(await readRawTurnEvents(stream(completed)), completed);
    await assert.rejects(readRawTurnEvents(stream([])), /no longer available/);
    const partial: UIMessageChunk[] = [{ type: "start", messageId: "partial" }];
    assert.deepEqual(await readRawTurnEvents(stream(partial)), partial);
    await assert.rejects(
      readRawTurnEvents(
        stream([
          { type: "data-stream-heartbeat", data: null, transient: true },
          {
            type: TURN_REPLAY_PART_TYPE,
            data: { complete: false, reason: "unavailable" },
            transient: true,
          },
        ]),
      ),
      /no longer available/,
    );
    await assert.rejects(
      readRawTurnEvents(
        new ReadableStream({
          start(controller) {
            controller.error(new Error("expired"));
          },
        }),
      ),
      /expired/,
    );
  });

  it("restores a durable run association from suspended approval discovery without answer text", () => {
    const session = createThreadSession();
    const user: UIMessage = {
      id: "user",
      role: "user",
      parts: [{ type: "text", text: "Update my deck" }],
    };
    const assistant: UIMessage = {
      id: "assistant",
      role: "assistant",
      parts: [],
    };
    session.messages = [user, assistant];
    session.pendingApprovalsByMessage.assistant = [
      {
        runId: "suspended-run",
        toolCallId: "write",
        toolName: "native_edit",
        input: {},
      },
    ];
    assert.deepEqual(rawEventsTurn(session, assistant), {
      runId: "suspended-run",
      messageId: "assistant",
      userInput: user,
    });
  });

  it("renders diagnostics and export on a reloaded activity-only turn", () => {
    const user: UIMessage = {
      id: "user",
      role: "user",
      parts: [{ type: "text", text: "Create a deck" }],
    };
    const assistant: UIMessage = {
      id: "interrupted",
      role: "assistant",
      parts: [
        {
          type: MODEL_ROUTE_PART_TYPE,
          data: { runId: "run", model: "selected-model", selection: "explicit" },
        },
        {
          type: "tool-native_edit",
          toolCallId: "edit",
          state: "output-available",
          input: { target: "deck" },
          output: { revision: 1 },
        },
      ],
    };
    const html = renderToStaticMarkup(
      createElement(ChatView, {
        messages: [user, assistant],
        status: "ready",
        error: null,
        sendMessage: () => undefined,
        showComposer: false,
        showSelectedModel: true,
        metrics: ["tokens"],
        regenerate: () => undefined,
        onExportMessage: () => undefined,
        onExportRawEvents: () => undefined,
        canExportRawEvents: () => true,
        diagnosticDestination: { owner: "genie", url: "https://example.test/trace" },
      }),
    );
    assert.match(html, /aria-label="Retry response"/);
    assert.match(html, /Export message/);
    assert.match(html, /selected-model-pill/);
    assert.match(html, /Open Genie conversation/);
  });

  it("renders model, retry and Raw Events when a reloaded turn has only saved input", () => {
    const user: UIMessage = {
      id: "user-only",
      role: "user",
      parts: [
        { type: "text", text: "List my decks" },
        {
          type: MODEL_ROUTE_PART_TYPE,
          data: { runId: "run", model: "selected-model", selection: "explicit" },
        },
      ],
    };
    for (const status of ["ready", "error", "submitted", "streaming", "finishing"] as const) {
      const html = renderToStaticMarkup(
        createElement(ChatView, {
          messages: [user],
          status,
          error: status === "error" ? new Error("Interrupted") : null,
          sendMessage: () => undefined,
          showComposer: false,
          showSelectedModel: true,
          regenerate: () => undefined,
          onExportFailedTurnRawEvents: () => undefined,
        }),
      );
      if (status === "submitted" || status === "streaming" || status === "finishing") {
        assert.doesNotMatch(
          html,
          /aria-label="Export Raw Events"|aria-label="Retry response"|selected-model-pill/,
        );
      } else {
        assert.match(html, /aria-label="Retry response"/);
        assert.match(html, /aria-label="Export Raw Events"/);
        assert.doesNotMatch(html, /selected-model-pill/);
        assert.doesNotMatch(html, /Export message|Export Markdown|Export PDF/);
      }
    }
  });

  it("hides every active turn segment's final row until settlement", () => {
    const messages: UIMessage[] = [
      { id: "user", role: "user", parts: [{ type: "text", text: "List decks" }] },
      ...["first", "second"].map((id): UIMessage => ({
        id,
        role: "assistant",
        parts: [
          { type: "text", text: `Response ${id}` },
          {
            type: MODEL_ROUTE_PART_TYPE,
            data: { runId: "run", model: "selected-model", selection: "explicit" },
          },
        ],
      })),
    ];
    for (const status of ["submitted", "streaming", "finishing", "ready", "error"] as const) {
      const html = renderToStaticMarkup(
        createElement(ChatView, {
          messages,
          status,
          error: status === "error" ? new Error("Interrupted") : null,
          sendMessage: () => undefined,
          showComposer: false,
          showSelectedModel: true,
          metrics: ["tokens"],
          regenerate: () => undefined,
          onExportMessage: () => undefined,
          onExportRawEvents: () => undefined,
          canExportRawEvents: () => true,
          diagnosticDestination: { owner: "genie", url: "https://example.test/trace" },
        }),
      );
      const finalControls =
        /Export message|Retry response|selected-model-pill|aria-label="Copy"|Open Genie conversation/;
      if (status === "ready" || status === "error") {
        assert.match(html, /Export message/);
        assert.match(html, /Retry response/);
        assert.match(html, /selected-model-pill/);
      } else {
        assert.doesNotMatch(html, finalControls);
      }
    }
  });

  it("exposes Raw Events from the native hook only for durable clients", () => {
    const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    try {
      for (const backgroundTurns of [false, true]) {
        Object.defineProperty(globalThis, "window", {
          configurable: true,
          value: {
            location: { origin: "http://localhost" },
            __appkit__: {
              plugins: {
                mastra: {
                  basePath: "/custom-mastra",
                  defaultAgent: "support",
                  agents: ["support"],
                  backgroundTurns,
                },
              },
            },
          },
        });
        _resetConfigCache();
        let view: ReturnType<typeof useMastraChat> | undefined;
        function Harness() {
          view = useMastraChat({ enableExport: true, enableThreads: false, enableFeedback: false });
          return null;
        }
        renderToStaticMarkup(createElement(Harness));
        assert.equal(typeof view?.onExportRawEvents, backgroundTurns ? "function" : "undefined");
      }
    } finally {
      if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
      else Reflect.deleteProperty(globalThis, "window");
      _resetConfigCache();
    }
  });

  it("does not expose Raw Events in a non-durable controlled chat", () => {
    for (const backgroundTurns of [false, true]) {
      const client = new MastraPluginClient({
        basePath: "/custom-mastra",
        defaultAgent: "support",
        agents: ["support"],
        backgroundTurns,
      });
      assert.equal(client.backgroundTurns, backgroundTurns);
    }
    const html = renderToStaticMarkup(
      createElement(ChatView, {
        messages: [{ id: "assistant", role: "assistant", parts: [{ type: "text", text: "Done" }] }],
        status: "ready",
        error: null,
        sendMessage: () => undefined,
        showComposer: false,
        onExportMessage: () => undefined,
      }),
    );
    assert.doesNotMatch(html, /Raw Events/);
  });

  it("keeps a Raw Events action after failure without an assistant bubble", () => {
    const html = renderToStaticMarkup(
      createElement(ChatView, {
        messages: [{ id: "user", role: "user", parts: [{ type: "text", text: "List decks" }] }],
        status: "error",
        error: new Error("MCP unavailable"),
        sendMessage: () => undefined,
        showComposer: false,
        onExportFailedTurnRawEvents: () => undefined,
        regenerate: () => undefined,
        rawEventsExportError: "Replay expired",
      }),
    );
    assert.match(html, /Raw Events/);
    assert.match(html, /aria-label="Export Raw Events"/);
    assert.match(html, /aria-label="Retry response"/);
    assert.doesNotMatch(html, />Retry<|>Raw Events</);
    assert.match(html, /MCP unavailable/);
    assert.match(html, /Replay expired/);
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
        {
          type: "data-model-route",
          data: {
            runId: "run-1",
            requestedModel: "fast",
            model: "first-model",
            selection: "ai-decide",
          },
        },
        {
          type: "data-model-usage",
          data: {
            runId: "run-1",
            model: "final-model",
            selection: "ai-decide",
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
          },
        },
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
      assert.deepEqual(JSON.parse(await captured!.text()), {
        userInput,
        replay: { complete: true },
        modelRequested: "fast",
        modelUsed: "final-model",
        events,
      });
      exportRawTurnEvents(
        "early-failure",
        userInput,
        [{ type: "error", errorText: "Failed before model selection" }],
        "requested-before-failure",
      );
      assert.equal(JSON.parse(await captured!.text()).modelRequested, "requested-before-failure");
      exportRawTurnEvents("partial", userInput, [{ type: "start", messageId: "partial" }]);
      assert.deepEqual(JSON.parse(await captured!.text()).replay, { complete: false });
      // Native UI conversion may close a suspended stream with finish. The
      // authoritative server completeness marker must override that artifact.
      exportRawTurnEvents("suspended", userInput, [
        { type: "finish" },
        {
          type: TURN_REPLAY_PART_TYPE,
          data: { complete: false, reason: "suspended" },
          transient: true,
        },
      ]);
      assert.deepEqual(JSON.parse(await captured!.text()).replay, {
        complete: false,
        reason: "suspended",
      });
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
