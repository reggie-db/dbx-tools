import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { _resetConfigCache } from "@databricks/appkit-ui/js";
import { RATE_LIMITED_TEXT, THREAD_TITLE_PART_TYPE } from "@dbx-tools/shared-mastra";
import { Window } from "happy-dom";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { useMastraChat } from "../src/react/mastra-chat.tsx";
import { turnFailureText } from "../src/support/turn-failure.ts";

const DOM_GLOBALS = [
  "window",
  "document",
  "navigator",
  "localStorage",
  "sessionStorage",
  "Node",
  "Element",
  "HTMLElement",
  "DocumentFragment",
  "MutationObserver",
  "Event",
  "CustomEvent",
  "IS_REACT_ACT_ENVIRONMENT",
];

describe("retrying a failed turn", () => {
  let originals: { name: string; descriptor: PropertyDescriptor | undefined }[] = [];
  let browser: Window;
  let root: Root;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    _resetConfigCache();
    browser = new Window({ url: "https://example.test", width: 1280, height: 800 });
    originals = DOM_GLOBALS.map((name) => ({
      name,
      descriptor: Object.getOwnPropertyDescriptor(globalThis, name),
    }));
    for (const name of DOM_GLOBALS) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        writable: true,
        value: name === "IS_REACT_ACT_ENVIRONMENT" ? true : Reflect.get(browser, name),
      });
    }
    const config = document.createElement("script");
    config.id = "__appkit__";
    config.type = "application/json";
    config.textContent = JSON.stringify({
      appName: "test-app",
      queries: {},
      endpoints: {},
      plugins: {
        mastra: { basePath: "/api/mastra", defaultAgent: "support", agents: ["support"] },
      },
    });
    document.head.append(config);
    const container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    globalThis.fetch = originalFetch;
    _resetConfigCache();
    await browser.happyDOM.close();
    for (const { name, descriptor } of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  it("keeps the failure on the response and replaces the saved turn under its server ids", async () => {
    let userId = "";
    let sends = 0;
    const deleted: string[] = [];
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof originalFetch>) => {
        const path = String(input instanceof Request ? input.url : input);
        const body = input instanceof Request ? await input.clone().text() : String(init?.body);
        if (path.includes("/chat/support")) {
          sends += 1;
          userId = JSON.parse(body).messages.at(-1).id;
          const answer =
            sends === 1
              ? { type: "error", errorText: RATE_LIMITED_TEXT }
              : { type: "finish", finishReason: "stop" };
          return new Response(
            `data: {"type":"start","messageId":"server-answer"}\n\n` +
              `data: ${JSON.stringify({ type: THREAD_TITLE_PART_TYPE, data: { title: "My Decks" }, transient: true })}\n\ndata: ${JSON.stringify(answer)}\n\ndata: [DONE]\n\n`,
            { headers: { "content-type": "text/event-stream" } },
          );
        }
        if (path.includes("delete")) {
          deleted.push(...JSON.parse(body).messageIds);
          return Response.json({ success: true });
        }
        if (path.includes("/messages")) {
          const saved = sends
            ? [
                { id: "server-answer", role: "assistant", parts: [] },
                { id: userId, role: "user", parts: [] },
              ]
            : [];
          return Response.json({ messages: [], uiMessages: saved });
        }
        return Response.json({ threads: [] });
      },
    });

    let chat!: ReturnType<typeof useMastraChat>;
    function Harness() {
      chat = useMastraChat({
        agentId: "support",
        enableFeedback: false,
        showModelPicker: false,
        suggestions: [],
        showWorkspaceIndicator: false,
      });
      return null;
    }
    // Drain queued work until the state under test appears, without a clock.
    const until = async (ready: () => boolean) => {
      for (let turn = 0; turn < 200 && !ready(); turn += 1) {
        await act(async () => new Promise<void>((resolve) => setImmediate(resolve)));
      }
      assert.ok(ready());
    };
    await act(async () => root.render(createElement(Harness)));
    await until(() => !chat.isLoadingHistory);

    await act(async () => chat.sendMessage({ text: "List my decks" }));
    await until(() => chat.status === "error");
    assert.equal(turnFailureText(chat.messages.at(-1)!), RATE_LIMITED_TEXT);
    // The title arrived before the failure, so it does not depend on a finished answer.
    assert.equal(
      chat.threads?.find((thread) => thread.id === chat.activeThreadId)?.title,
      "My Decks",
    );

    await act(async () => chat.regenerate!());
    await until(() => sends === 2 && chat.status === "ready");

    assert.deepEqual(deleted, [userId, "server-answer"]);
    assert.equal(sends, 2);
  });
});
