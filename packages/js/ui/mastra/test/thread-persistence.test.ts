import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { _resetConfigCache } from "@databricks/appkit-ui/js";
import {
  AUTH_BASE_PATH,
  AUTH_GATE_PLUGIN_NAME,
  AUTH_GATE_SERVER_TIMING_NAME,
} from "@dbx-tools/shared-auth";
import { Window } from "happy-dom";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { useMastraChat } from "../src/react/mastra-chat.tsx";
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

  const mountChat = async () => {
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
      root.render(createElement(Harness));
    });
    await act(async () => {
      await Promise.resolve();
    });
    return chat;
  };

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
