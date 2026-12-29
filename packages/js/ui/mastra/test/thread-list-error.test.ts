import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { Window } from "happy-dom";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import type { ChatViewProps } from "../src/react/types.ts";

const DOM_GLOBALS = [
  "window",
  "document",
  "navigator",
  "localStorage",
  "Node",
  "Element",
  "HTMLElement",
  "DocumentFragment",
  "MutationObserver",
  "NodeFilter",
  "CustomEvent",
  "Event",
  "KeyboardEvent",
  "MouseEvent",
  "PointerEvent",
  "getComputedStyle",
  "ResizeObserver",
  "requestAnimationFrame",
  "cancelAnimationFrame",
];

describe("conversation list failure", () => {
  let originals: { name: string; descriptor: PropertyDescriptor | undefined }[] = [];
  let browser: Window;
  let root: Root;
  let container: HTMLElement;

  beforeEach(() => {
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
    await browser.happyDOM.close();
    for (const { name, descriptor } of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  const render = async (props: Partial<ChatViewProps>) => {
    const { ChatView } = await import("../src/react/chat-view.tsx");
    await act(async () =>
      root.render(
        createElement(ChatView, {
          messages: [],
          status: "ready",
          sendMessage: () => undefined,
          threads: [],
          onSelectThread: () => undefined,
          onNewThread: () => undefined,
          ...props,
        }),
      ),
    );
  };

  const alert = () => document.querySelector<HTMLElement>('[role="alert"]');
  const retry = () =>
    [...(alert()?.querySelectorAll("button") ?? [])].find(
      (button) => button.textContent === "Retry",
    );
  const tabTitles = () =>
    [...document.querySelectorAll('[data-slot="aui_thread-tab-title"]')].map(
      (title) => title.textContent,
    );

  it("replaces the empty state with an error and Retry in the docked list", async () => {
    let retries = 0;
    const failure = {
      threadsError: new Error("upstream detail"),
      onRetryThreads: () => {
        retries += 1;
      },
    };
    await render(failure);
    assert.match(alert()?.textContent ?? "", /Could not load conversations\./);
    assert.doesNotMatch(container.textContent ?? "", /No conversations yet|upstream detail/);
    await act(async () => retry()!.click());
    assert.equal(retries, 1);

    await render({ ...failure, isLoadingThreads: true });
    assert.equal(alert(), null);
    assert.match(container.textContent ?? "", /Loading conversations/);

    await render({ threadsError: null });
    assert.equal(alert(), null);
    assert.match(container.textContent ?? "", /No conversations yet/);
  });

  it("keeps loaded conversations listed beside the error", async () => {
    await render({
      threads: [{ id: "a", title: "Quarterly plan" }],
      threadsError: new Error("offline"),
      onRetryThreads: () => undefined,
    });
    assert.match(alert()?.textContent ?? "", /Could not refresh conversations\./);
    assert.match(container.textContent ?? "", /Quarterly plan/);
  });

  it("offers Retry from the tab history popover", async () => {
    let retries = 0;
    await render({
      threadPlacement: "top",
      threadsError: new Error("offline"),
      onRetryThreads: () => {
        retries += 1;
      },
    });
    assert.equal(alert(), null);
    const trigger = [...container.querySelectorAll("button")].find((button) =>
      button.querySelector(".lucide-history"),
    );
    assert.ok(trigger);
    await act(async () => trigger.click());
    assert.match(alert()?.textContent ?? "", /Could not load conversations\./);
    await act(async () => retry()!.click());
    assert.equal(retries, 1);
  });

  it("keeps open tabs through a failed load and closes a deleted one", async () => {
    const threads = [
      { id: "a", title: "First" },
      { id: "b", title: "Second" },
    ];
    await render({ threadPlacement: "top", threads, activeThreadId: "a" });
    await render({ threadPlacement: "top", threads, activeThreadId: "b" });
    assert.deepEqual(tabTitles(), ["First", "Second"]);

    await render({
      threadPlacement: "top",
      threads: [],
      activeThreadId: "b",
      threadsError: new Error("offline"),
    });
    assert.equal(tabTitles().length, 2);

    await render({ threadPlacement: "top", threads: [threads[1]!], activeThreadId: "b" });
    assert.deepEqual(tabTitles(), ["Second"]);
  });
});
