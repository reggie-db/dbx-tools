import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { _resetConfigCache } from "@databricks/appkit-ui/js";
import {
  AUTH_BASE_PATH,
  AUTH_GATE_PLUGIN_NAME,
  AUTH_GATE_SERVER_TIMING_NAME,
} from "@dbx-tools/shared-auth";
import { Window } from "happy-dom";
import { act, createElement, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";

import { useMastraChat } from "../src/react/mastra-chat.tsx";
import { activeRunStorageKey, storeActiveRun } from "../src/support/active-runs.ts";
import { threadStorageKey } from "../src/support/thread-persistence.ts";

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
];

describe("thread persistence", () => {
  it("keeps legacy storage unscoped when no browser identity is available", () => {
    assert.equal(
      threadStorageKey("/api/mastra", "support"),
      "dbx-mastra-thread:/api/mastra:support",
    );
  });

  it("isolates selected threads by verified browser identity", () => {
    assert.equal(
      threadStorageKey("/api/mastra", "support", "reggie.pierce+test@databricks.com"),
      "dbx-mastra-thread:/api/mastra:support:reggie.pierce%2Btest%40databricks.com",
    );
    assert.notEqual(
      threadStorageKey("/api/mastra", "support", "reggie.pierce+test@databricks.com"),
      threadStorageKey("/api/mastra", "support", "reggie.pierce@databricks.com"),
    );
  });
});

describe("useMastraChat auth gate status probing", () => {
  let originals: { name: string; descriptor: PropertyDescriptor | undefined }[] = [];
  let browser: Window;
  let root: Root;
  let container: HTMLElement;
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    _resetConfigCache();
    browser = new Window({ url: "https://example.test", width: 1280, height: 800 });
    const names = [...DOM_GLOBALS, "IS_REACT_ACT_ENVIRONMENT"];
    originals = names.map((name) => ({
      name,
      descriptor: Object.getOwnPropertyDescriptor(globalThis, name),
    }));
    for (const name of names) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        writable: true,
        value: name === "IS_REACT_ACT_ENVIRONMENT" ? true : Reflect.get(browser, name),
      });
    }
    container = document.createElement("div");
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

  const setPluginsConfig = (plugins: Record<string, unknown>) => {
    _resetConfigCache();
    const existing = document.getElementById("__appkit__");
    if (existing) existing.remove();
    const script = document.createElement("script");
    script.id = "__appkit__";
    script.type = "application/json";
    script.textContent = JSON.stringify({
      appName: "test-app",
      queries: {},
      endpoints: {},
      plugins,
    });
    document.head.append(script);
  };

  const mountChat = async (strict = false) => {
    let chat: ReturnType<typeof useMastraChat> | undefined;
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
    await act(async () => {
      const harness = createElement(Harness);
      root.render(strict ? createElement(StrictMode, {}, harness) : harness);
    });
    await act(async () => {
      await Promise.resolve();
    });
    return chat;
  };

  it("resumes a stored run after Strict Mode restarts the hydration effect", async () => {
    setPluginsConfig({
      mastra: {
        basePath: "/api/mastra",
        defaultAgent: "support",
        agents: ["support"],
        backgroundTurns: true,
      },
    });
    const threadId = "saved-thread";
    localStorage.setItem(threadStorageKey("/api/mastra", "support"), threadId);
    await storeActiveRun(activeRunStorageKey("/api/mastra", "support"), {
      threadId,
      runId: "saved-run",
      assistantId: "assistant",
      userMessage: { id: "user", role: "user", parts: [{ type: "text", text: "Continue" }] },
      startedAt: Date.now(),
    });
    const replays: string[] = [];
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input]: Parameters<typeof originalFetch>) => {
        const path = String(input);
        if (path.includes("saved-run")) {
          replays.push(path);
          return new Response('data: {"type":"finish"}\n\ndata: [DONE]\n\n', {
            headers: { "content-type": "text/event-stream" },
          });
        }
        return Response.json({ threads: [], messages: [] });
      },
    });
    await mountChat(true);
    assert.equal(replays.length, 1);
  });

  it("retains the conversation when clearing fails and resets it after a successful retry", async () => {
    setPluginsConfig({
      mastra: { basePath: "/api/mastra", defaultAgent: "support", agents: ["support"] },
    });
    let refused = true;
    let missing: { status: number; message: string } | undefined;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input, init]: Parameters<typeof originalFetch>) => {
        if (init?.method === "DELETE" || (input instanceof Request && input.method === "DELETE")) {
          if (missing) {
            return Response.json({ error: missing.message }, { status: missing.status });
          }
          return refused
            ? Response.json({ message: "refused" }, { status: 403 })
            : Response.json({});
        }
        if (!String(input).includes("/chat/support")) return Response.json({ threads: [] });
        return new Response('data: {"type":"finish"}\n\ndata: [DONE]\n\n', {
          headers: { "content-type": "text/event-stream" },
        });
      },
    });
    let chat!: ReturnType<typeof useMastraChat>;
    function Harness() {
      chat = useMastraChat({ agentId: "support", suggestions: [], enableClear: true });
      return null;
    }
    await act(async () => root.render(createElement(Harness)));
    await act(async () => chat.sendMessage({ text: "Keep this question" }));
    const before = chat.messages;
    assert.ok(before.length > 0);
    await act(async () => {
      await assert.rejects(async () => chat.onClear!());
    });
    assert.deepEqual(chat.messages, before);
    refused = false;
    await act(async () => {
      await chat.onClear!();
    });
    assert.deepEqual(chat.messages, []);
    // Nothing stored on the server counts as cleared: an unsaved thread, or memory turned off.
    for (const [status, message] of [
      [404, "Thread not found"],
      [400, "Memory is not initialized"],
    ] as const) {
      missing = { status, message };
      await act(async () => chat.sendMessage({ text: "Another question" }));
      assert.ok(chat.messages.length > 0);
      await act(async () => {
        await chat.onClear!();
      });
      assert.deepEqual(chat.messages, []);
    }
  });

  it("keeps a queued follow-up in its original sidebar row after switching threads", async () => {
    setPluginsConfig({
      mastra: { basePath: "/api/mastra", defaultAgent: "support", agents: ["support"] },
    });
    let finish!: () => void;
    const first = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let turns = 0;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input]: Parameters<typeof originalFetch>) => {
        if (!String(input).includes("/chat/support")) return Response.json({ threads: [] });
        if (++turns === 1) await first;
        return new Response('data: {"type":"finish"}\n\ndata: [DONE]\n\n', {
          headers: { "content-type": "text/event-stream" },
        });
      },
    });
    let chat!: ReturnType<typeof useMastraChat>;
    function Harness() {
      chat = useMastraChat({ agentId: "support", suggestions: [] });
      return null;
    }
    await act(async () => root.render(createElement(Harness)));
    const id = chat.activeThreadId;
    await act(async () => chat.sendMessage({ text: "First question" }));
    await act(async () => chat.sendMessage({ text: "Queued question" }));
    await act(async () => chat.onNewThread?.());
    await act(async () => finish());
    assert.equal(turns, 2);
    assert.notEqual(chat.activeThreadId, id);
    assert.deepEqual(
      chat.threads?.map((thread) => [thread.id, thread.title]),
      [[id, "First question"]],
    );
  });

  it("makes no auth status request when no auth gate is configured", async () => {
    setPluginsConfig({
      mastra: { basePath: "/api/mastra", defaultAgent: "support", agents: ["support"] },
    });
    const urls: string[] = [];
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input]: Parameters<typeof originalFetch>) => {
        const url = String(input);
        urls.push(url);
        if (url.includes("/threads")) return Response.json({ threads: [] });
        return new Response("not found", { status: 404 });
      },
    });

    const chat = await mountChat();
    assert.ok(chat?.activeThreadId);
    assert.equal(
      urls.some((url) => url.includes(AUTH_BASE_PATH)),
      false,
      `Unexpected auth status request in: ${urls.join(", ")}`,
    );
    assert.equal(
      localStorage.getItem(threadStorageKey("/api/mastra", "support")),
      chat.activeThreadId,
    );
  });

  it("keeps platform storage when a mounted plugin reports the gate disabled", async () => {
    setPluginsConfig({
      mastra: { basePath: "/api/mastra", defaultAgent: "support", agents: ["support"] },
      [AUTH_GATE_PLUGIN_NAME]: { enabled: true, basePath: "/custom/auth" },
    });
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input]: Parameters<typeof originalFetch>) =>
        Response.json(
          String(input) === "/custom/auth/status"
            ? { enabled: false, authenticated: false }
            : { threads: [] },
        ),
    });
    const key = threadStorageKey("/api/mastra", "support");
    localStorage.setItem(key, "platform");
    const chat = await mountChat();
    assert.equal(chat?.activeThreadId, "platform");
  });

  for (const [name, body] of [
    ["failed check", null],
    ["signed out", { enabled: true, authenticated: false }],
    ["missing email", { enabled: true, authenticated: true }],
  ] as const) {
    it(`does not use shared storage after a gated ${name}`, async () => {
      setPluginsConfig({
        mastra: { basePath: "/api/mastra", defaultAgent: "support", agents: ["support"] },
        [AUTH_GATE_PLUGIN_NAME]: { enabled: true },
      });
      globalThis.fetch = new Proxy(originalFetch, {
        apply: async (_target, _receiver, [input]: Parameters<typeof originalFetch>) =>
          String(input) === `${AUTH_BASE_PATH}/status`
            ? Response.json(body, { status: body ? 200 : 503 })
            : Response.json({ threads: [] }),
      });
      const key = threadStorageKey("/api/mastra", "support");
      localStorage.setItem(key, "another-user");
      const chat = await mountChat();
      assert.ok(chat?.activeThreadId);
      assert.notEqual(chat.activeThreadId, "another-user");
      assert.equal(chat.threadTabsStorageKey, undefined);
      assert.equal(chat.isLoadingHistory, false);
      await act(async () => chat.onNewThread?.());
      assert.equal(localStorage.getItem(key), "another-user");
    });
  }

  it("scopes browser storage to the signed-in user when AuthGatePlugin is published", async () => {
    setPluginsConfig({
      mastra: { basePath: "/api/mastra", defaultAgent: "support", agents: ["support"] },
      [AUTH_GATE_PLUGIN_NAME]: { enabled: true, basePath: AUTH_BASE_PATH },
    });
    const urls: string[] = [];
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input]: Parameters<typeof originalFetch>) => {
        const url = String(input);
        urls.push(url);
        if (url === `${AUTH_BASE_PATH}/status`) {
          return Response.json({
            enabled: true,
            authenticated: true,
            email: "Alice@Example.com",
          });
        }
        if (url.includes("/threads")) return Response.json({ threads: [] });
        return new Response("not found", { status: 404 });
      },
    });

    const chat = await mountChat();
    assert.ok(chat?.activeThreadId);
    assert.equal(urls.includes(`${AUTH_BASE_PATH}/status`), true);
    assert.equal(
      localStorage.getItem(threadStorageKey("/api/mastra", "support", "alice@example.com")),
      chat.activeThreadId,
    );
    assert.equal(localStorage.getItem(threadStorageKey("/api/mastra", "support")), null);
  });

  it("reuses the demo gate session even when navigation timing has no marker", async () => {
    const { AuthGate } = await import("@dbx-tools/ui/auth/react");
    setPluginsConfig({
      mastra: { basePath: "/api/mastra", defaultAgent: "support", agents: ["support"] },
    });
    let checks = 0;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input]: Parameters<typeof originalFetch>) => {
        if (String(input) === `${AUTH_BASE_PATH}/status`) {
          checks++;
          return Response.json({ enabled: true, authenticated: true, email: "carol@example.com" });
        }
        return Response.json({ threads: [] });
      },
    });
    function Chat() {
      useMastraChat({ agentId: "support", suggestions: [] });
      return null;
    }
    await act(async () => root.render(createElement(AuthGate, { children: createElement(Chat) })));
    assert.equal(checks, 1);
    assert.ok(
      localStorage.getItem(threadStorageKey("/api/mastra", "support", "carol@example.com")),
    );
    assert.equal(localStorage.getItem(threadStorageKey("/api/mastra", "support")), null);
  });

  it("scopes browser storage when a standalone tunnel proxy advertises Server-Timing", async () => {
    setPluginsConfig({
      mastra: { basePath: "/api/mastra", defaultAgent: "support", agents: ["support"] },
    });
    const originalGetEntriesByType = globalThis.performance.getEntriesByType;
    const navigation = Object.assign(new PerformanceMark("navigation"), {
      serverTiming: [{ name: AUTH_GATE_SERVER_TIMING_NAME }],
    });
    globalThis.performance.getEntriesByType = (type) => (type === "navigation" ? [navigation] : []);
    const urls: string[] = [];
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async (_target, _receiver, [input]: Parameters<typeof originalFetch>) => {
        const url = String(input);
        urls.push(url);
        if (url === `${AUTH_BASE_PATH}/status`) {
          return Response.json({
            enabled: true,
            authenticated: true,
            email: "bob@example.com",
          });
        }
        if (url.includes("/threads")) return Response.json({ threads: [] });
        return new Response("not found", { status: 404 });
      },
    });

    try {
      const chat = await mountChat();
      assert.ok(chat?.activeThreadId);
      assert.equal(urls.includes(`${AUTH_BASE_PATH}/status`), true);
      assert.equal(
        localStorage.getItem(threadStorageKey("/api/mastra", "support", "bob@example.com")),
        chat.activeThreadId,
      );
    } finally {
      globalThis.performance.getEntriesByType = originalGetEntriesByType;
    }
  });
});
