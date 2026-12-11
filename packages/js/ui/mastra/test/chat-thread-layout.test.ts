import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { overflowFadeState } from "../src/react/_overflow-fade-text.tsx";
import { centeredThreadTabScrollLeft } from "../src/react/_thread-tab-scroll.ts";
import { ChatThreadLayout } from "../src/react/chat-thread-layout.tsx";
import { ThreadSidebar } from "../src/react/thread-sidebar.tsx";
import { ThreadTabs } from "../src/react/thread-tabs.tsx";

describe("chat thread layout", () => {
  it("keeps the narrow assistant inside the host's keyboard-aware viewport", async () => {
    const source = await readFile(
      new URL("../src/react/mastra-assistant.tsx", import.meta.url),
      "utf8",
    );
    assert.match(source, /isModal && "absolute inset-0"/);
    assert.doesNotMatch(source, /isNarrow && "fixed inset-0"/);
    assert.match(source, /!isNarrow && \(effectiveMode === "overlay" \|\| !isOpen\) && "fixed"/);
  });

  it("allows the frame to shrink inside narrow host panes", () => {
    const html = renderToStaticMarkup(
      createElement(ChatThreadLayout, {
        children: createElement("div", null, "Transcript"),
        className: "flex-1",
        threads: undefined,
        threadPlacement: "disabled",
        threadTabsStorageKey: undefined,
        threadBarActions: undefined,
        threadHistoryLeadingActions: undefined,
        threadSidebarHeaderActions: undefined,
        showThreadBarActions: true,
        threadNewIcon: undefined,
        threadHistoryIcon: undefined,
        activeThreadId: undefined,
        streamingThreadIds: [],
        isLoadingThreads: false,
        onSelectThread: undefined,
        onNewThread: undefined,
        onDeleteThread: undefined,
        onRenameThread: undefined,
        onCancelThread: undefined,
        sidebarOpen: undefined,
        onToggleSidebar: undefined,
      }),
    );

    assert.match(html, /data-slot="aui_thread-frame"[^>]*class="[^"]*min-w-0/);
  });

  it("uses conversation drawer navigation rather than tabs on narrow screens", () => {
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { innerWidth: 375 },
    });
    try {
      const html = renderToStaticMarkup(
        createElement(ChatThreadLayout, {
          children: createElement("div", null, "Transcript"),
          className: "flex-1",
          threads: [{ id: "one", title: "Conversation" }],
          threadPlacement: "auto",
          threadTabsStorageKey: undefined,
          threadBarActions: undefined,
          threadHistoryLeadingActions: undefined,
          threadSidebarHeaderActions: undefined,
          showThreadBarActions: true,
          threadNewIcon: undefined,
          threadHistoryIcon: undefined,
          activeThreadId: "one",
          streamingThreadIds: [],
          isLoadingThreads: false,
          onSelectThread: () => undefined,
          onNewThread: () => undefined,
          onDeleteThread: undefined,
          onRenameThread: undefined,
          onCancelThread: undefined,
          sidebarOpen: undefined,
          onToggleSidebar: undefined,
        }),
      );
      assert.match(html, /Show conversations/);
      assert.doesNotMatch(html, /aui_thread-tab-list/);
    } finally {
      if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
      else Reflect.deleteProperty(globalThis, "window");
    }
  });

  it("places the narrow conversation toggle in the shared header without a second toolbar", () => {
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { innerWidth: 375 },
    });
    try {
      const html = renderToStaticMarkup(
        createElement(ChatThreadLayout, {
          children: createElement("div", null, "Transcript"),
          renderHeader: (navigation) => createElement("header", null, navigation, "Assistant"),
          className: "flex-1",
          threads: [{ id: "one", title: "Conversation" }],
          threadPlacement: "auto",
          threadTabsStorageKey: undefined,
          threadBarActions: undefined,
          threadHistoryLeadingActions: undefined,
          threadSidebarHeaderActions: undefined,
          showThreadBarActions: true,
          threadNewIcon: undefined,
          threadHistoryIcon: undefined,
          activeThreadId: "one",
          streamingThreadIds: [],
          isLoadingThreads: false,
          onSelectThread: () => undefined,
          onNewThread: () => undefined,
          onDeleteThread: undefined,
          onRenameThread: undefined,
          onCancelThread: undefined,
          sidebarOpen: undefined,
          onToggleSidebar: undefined,
        }),
      );
      assert.match(html, /<header>.*aria-label="Show conversations".*Assistant<\/header>/);
      assert.equal((html.match(/aria-label="Show conversations"/g) ?? []).length, 1);
      assert.doesNotMatch(html, /aui_thread-tab-list/);
    } finally {
      if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
      else Reflect.deleteProperty(globalThis, "window");
    }
  });

  it("falls back to the compact desktop toggle when a responsive header is omitted", () => {
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: { innerWidth: 1024 },
    });
    try {
      const html = renderToStaticMarkup(
        createElement(ChatThreadLayout, {
          children: createElement("div", null, "Transcript"),
          renderHeader: (navigation, layout) =>
            layout.isNarrow ? createElement("header", null, navigation, "Assistant") : null,
          className: "flex-1",
          threads: [{ id: "one", title: "Conversation" }],
          threadPlacement: "auto",
          threadTabsStorageKey: undefined,
          threadBarActions: undefined,
          threadHistoryLeadingActions: undefined,
          threadSidebarHeaderActions: undefined,
          showThreadBarActions: true,
          threadNewIcon: undefined,
          threadHistoryIcon: undefined,
          activeThreadId: "one",
          streamingThreadIds: [],
          isLoadingThreads: false,
          onSelectThread: () => undefined,
          onNewThread: () => undefined,
          onDeleteThread: undefined,
          onRenameThread: undefined,
          onCancelThread: undefined,
          sidebarOpen: false,
          onToggleSidebar: undefined,
        }),
      );
      assert.doesNotMatch(html, /<header>/);
      assert.match(html, /aria-label="Show conversations"/);
    } finally {
      if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
      else Reflect.deleteProperty(globalThis, "window");
    }
  });

  it("centers a selected conversation within the available tab viewport", () => {
    assert.equal(
      centeredThreadTabScrollLeft({
        currentScrollLeft: 120,
        viewportWidth: 400,
        scrollWidth: 1000,
        tabLeft: 280,
        tabWidth: 160,
      }),
      280,
    );
  });

  it("clamps centered conversation tabs at both strip edges", () => {
    assert.equal(
      centeredThreadTabScrollLeft({
        currentScrollLeft: 0,
        viewportWidth: 400,
        scrollWidth: 1000,
        tabLeft: 20,
        tabWidth: 160,
      }),
      0,
    );
    assert.equal(
      centeredThreadTabScrollLeft({
        currentScrollLeft: 580,
        viewportWidth: 400,
        scrollWidth: 1000,
        tabLeft: 300,
        tabWidth: 160,
      }),
      600,
    );
  });

  it("shows tab actions while keeping horizontal overflow unobtrusive", () => {
    const html = renderToStaticMarkup(
      createElement(ThreadTabs, {
        openThreadIds: ["a", "b"],
        threads: [
          { id: "a", title: "First" },
          { id: "b", title: "Second" },
        ],
        activeThreadId: "b",
        onSelect: () => undefined,
        onCloseTab: () => undefined,
        onCloseTabsToSide: () => undefined,
      }),
    );

    assert.match(html, /aria-label="Tab actions"/);
    assert.match(html, /aria-label="Close tab"/);
    assert.match(html, /data-slot="aui_thread-tab-list"/);
    assert.match(html, /bg-muted\/40/);
    assert.match(html, /gap-0\.5/);
    assert.match(html, /bg-background text-foreground shadow-sm/);
    assert.match(html, /items-center overflow-hidden rounded/);
    assert.match(html, /absolute inset-y-0 right-0 z-10 flex items-center gap-0 pr-0\.5/);
    assert.match(html, /data-slot="aui_thread-tab-title"/);
    assert.match(html, /overflow-hidden whitespace-nowrap/);
    assert.doesNotMatch(html, /text-overflow/);
    assert.match(html, /data-slot="aui_thread-tab-actions"/);
    assert.match(html, /data-slot="aui_thread-tab-select"/);
    assert.match(html, /data-slot="aui_thread-tab-scroll-region"/);
    assert.doesNotMatch(html, /bg-gradient-to-l/);
    assert.doesNotMatch(html, /group-hover:opacity-100/);
  });

  it("fades only the tab-strip edges with hidden overflow", async () => {
    const stylesheet = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
    const source = await readFile(new URL("../src/react/thread-tabs.tsx", import.meta.url), "utf8");
    assert.match(stylesheet, /data-overflow-left="true"/);
    assert.match(stylesheet, /data-overflow-right="true"/);
    assert.match(stylesheet, /mask-image: linear-gradient/);
    assert.match(stylesheet, /data-has-menu-actions="true"/);
    assert.match(stylesheet, /data-overflow="true"/);
    assert.match(stylesheet, /data-overflow-with-actions="true"/);
    assert.match(stylesheet, /var\(--aui-overflow-action-inset\)/);
    assert.match(stylesheet, /aui_thread-tab[^}]+:has\(:focus-visible\)/s);
    assert.doesNotMatch(stylesheet, /\[data-slot="aui_thread-tab"\][^{\n]*:focus-within/);
    assert.match(stylesheet, /aui_thread-tab-scroll-region/);
    assert.match(stylesheet, /@media \(max-width: 767px\), \(pointer: coarse\)/);
    assert.match(stylesheet, /height: 2\.75rem/);
    assert.match(stylesheet, /min-width: 10rem/);
    assert.match(stylesheet, /aui_thread-tab-actions[^}]+display: none/s);
    assert.match(source, /<ContextMenuTrigger asChild>\{tab\}<\/ContextMenuTrigger>/);
    assert.match(source, /showClose=\{Boolean\(onCloseTab\)\}/);
  });

  it("only fades titles that reach the visible or action edge", () => {
    assert.deepEqual(overflowFadeState(70, 120, 38), {
      overflow: false,
      overflowWithActions: false,
    });
    assert.deepEqual(overflowFadeState(100, 120, 38), {
      overflow: false,
      overflowWithActions: true,
    });
    assert.deepEqual(overflowFadeState(140, 120, 38), {
      overflow: true,
      overflowWithActions: true,
    });
  });

  it("shows delete while omitting unavailable tab actions", () => {
    const noActionsHtml = renderToStaticMarkup(
      createElement(ThreadTabs, {
        openThreadIds: ["a"],
        threads: [{ id: "a", title: "First" }],
        activeThreadId: "a",
        onSelect: () => undefined,
        onCloseTab: () => undefined,
        onCloseTabsToSide: () => undefined,
      }),
    );
    const deleteOnlyHtml = renderToStaticMarkup(
      createElement(ThreadTabs, {
        openThreadIds: ["a"],
        threads: [{ id: "a", title: "First" }],
        activeThreadId: "a",
        onSelect: () => undefined,
        onCloseTab: () => undefined,
        onDelete: () => undefined,
      }),
    );
    const firstTabHtml = renderToStaticMarkup(
      createElement(ThreadTabs, {
        openThreadIds: ["a", "b"],
        threads: [
          { id: "a", title: "First" },
          { id: "b", title: "Second" },
        ],
        activeThreadId: "a",
        onSelect: () => undefined,
        onCloseTab: () => undefined,
        onCloseTabsToSide: () => undefined,
      }),
    );

    assert.doesNotMatch(noActionsHtml, /aria-label="Tab actions"/);
    assert.match(deleteOnlyHtml, /aria-label="Tab actions"/);
    assert.doesNotMatch(firstTabHtml, /disabled=""/);
  });

  it("keeps inactive history rows to one line and expands selected context only", () => {
    const html = renderToStaticMarkup(
      createElement(ThreadSidebar, {
        threads: [
          {
            id: "active",
            title: "Selected",
            preview: "Selected conversation detail",
            updatedAt: "2026-12-07T12:00:00.000Z",
          },
          { id: "other", title: "Other", preview: "Hidden inactive detail" },
        ],
        activeThreadId: "active",
        onSelect: () => undefined,
        onDelete: () => undefined,
      }),
    );

    assert.match(html, /data-slot="aui_thread-sidebar-title"/);
    assert.match(html, /overflow-hidden whitespace-nowrap/);
    assert.match(html, /data-slot="aui_thread-sidebar-actions"/);
    assert.match(html, /data-slot="aui_thread-sidebar-preview"/);
    assert.match(html, /grid-cols-\[minmax\(0,1fr\)_auto\]/);
    assert.match(html, /Selected conversation detail/);
    assert.doesNotMatch(html, /Hidden inactive detail/);
    assert.equal((html.match(/data-slot="aui_thread-sidebar-preview"/g) ?? []).length, 1);
    assert.ok(
      html.indexOf('aria-label="Conversation actions"') < html.indexOf("<time"),
      "conversation actions render immediately before the activity timestamp",
    );
  });

  it("does not render the selected history preview line before content arrives", () => {
    const html = renderToStaticMarkup(
      createElement(ThreadSidebar, {
        threads: [
          { id: "active", title: "Selected" },
          { id: "other", title: "Other" },
        ],
        activeThreadId: "active",
        onSelect: () => undefined,
      }),
    );

    assert.doesNotMatch(html, /data-slot="aui_thread-sidebar-preview"/);
    assert.doesNotMatch(html, /animate-spin/);
  });

  it("leaves active conversation progress to the transcript", () => {
    const html = renderToStaticMarkup(
      createElement(ThreadSidebar, {
        threads: [{ id: "active", title: "Selected" }],
        activeThreadId: "active",
        streamingThreadIds: ["active"],
        onSelect: () => undefined,
      }),
    );

    assert.doesNotMatch(html, /aria-label="Streaming"/);
  });

  it("keeps compact sidebar history rows to one line", () => {
    const html = renderToStaticMarkup(
      createElement(ThreadSidebar, {
        threads: [{ id: "active", title: "Selected", preview: "Secondary detail" }],
        activeThreadId: "active",
        showActivePreview: false,
        onSelect: () => undefined,
      }),
    );

    assert.doesNotMatch(html, /data-slot="aui_thread-sidebar-preview"/);
    assert.doesNotMatch(html, /Secondary detail/);
  });

  it("uses the tab-style alpha fade and no row-button focus border", async () => {
    const stylesheet = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
    assert.match(stylesheet, /aui_thread-sidebar-select[^}]+box-shadow: none/s);
    assert.match(stylesheet, /aui_thread-sidebar-actions[^}]+opacity: 1/s);
    assert.match(stylesheet, /aui_thread-sidebar-title[^}]+mask-image: linear-gradient/s);
    assert.match(stylesheet, /aui_thread-sidebar-preview[^}]+mask-image: linear-gradient/s);
  });
});
