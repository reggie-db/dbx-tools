import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { Window } from "happy-dom";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

import { ChatView } from "../src/react/chat-view.tsx";
import { DataGrid } from "../src/react/data-grid.tsx";

const DOM_GLOBALS = [
  "window",
  "document",
  "navigator",
  "Node",
  "Element",
  "HTMLElement",
  "DocumentFragment",
  "MutationObserver",
  "Event",
  "CustomEvent",
];

const statementResponse = (truncated: boolean, rowCount: number) => ({
  columns: ["store", "sales"],
  rows: [
    { store: "Altoona", sales: 1420 },
    { store: "State College", sales: 1180 },
  ],
  rowCount,
  truncated,
  visualization: {
    manifest: {
      schema: {
        columns: [
          { name: "store", type_name: "STRING" },
          { name: "sales", type_name: "INT" },
        ],
      },
      total_row_count: rowCount,
      truncated,
    },
    result: {
      data_array: [
        ["Altoona", "1420"],
        ["State College", "1180"],
      ],
    },
  },
});

describe("DataGrid toolbar", () => {
  it("omits standalone row counts for complete tables", () => {
    const html = renderToStaticMarkup(
      createElement(DataGrid, {
        columns: ["store", "sales"],
        rows: [
          { store: "Altoona", sales: 1420 },
          { store: "State College", sales: 1180 },
        ],
        truncated: false,
        rowCount: 2,
      }),
    );
    assert.doesNotMatch(html, /\b2 rows\b/);
    assert.match(html, /Columns/);
    assert.match(html, /Export/);
  });

  it("keeps the truncation notice when rows are capped", () => {
    const html = renderToStaticMarkup(
      createElement(DataGrid, {
        title: "Regional sales",
        columns: ["store", "sales"],
        rows: [
          { store: "Altoona", sales: 1420 },
          { store: "State College", sales: 1180 },
        ],
        truncated: true,
        rowCount: 25,
      }),
    );
    assert.match(html, /Regional sales/);
    assert.match(html, /Showing 2 of 25 rows/);
  });
});

describe("ChatView result table titles", () => {
  let originals: { name: string; descriptor: PropertyDescriptor | undefined }[] = [];
  let browser: Window;
  let root: Root;
  let container: HTMLElement;
  const originalFetch = globalThis.fetch;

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
    await act(async () => {
      root.unmount();
    });
    container.remove();
    globalThis.fetch = originalFetch;
    for (const { name, descriptor } of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
    await browser.happyDOM.close();
  });

  it("renders a host title in the toolbar without a complete row count, and keeps truncated counts", async () => {
    const completeId = "01f1d46a-94ed-1d92-932d-f8b2d193bbe1";
    const truncatedId = "01f1d46a-94ed-1d92-932d-f8b2d193bbe2";
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith(completeId)) {
        return new Response(JSON.stringify(statementResponse(false, 2)), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.endsWith(truncatedId)) {
        return new Response(JSON.stringify(statementResponse(true, 18)), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    const titles: Record<string, string> = {
      [completeId]: "Store summary",
      [truncatedId]: "Top stores",
    };

    await act(async () => {
      root.render(
        createElement(ChatView, {
          status: "ready",
          sendMessage: () => undefined,
          threadPlacement: "disabled",
          resultTitle: ({ statementId }) => titles[statementId],
          messages: [
            {
              id: "assistant-1",
              role: "assistant",
              parts: [{ type: "text", text: `[data:${completeId}]\n\n[data:${truncatedId}]` }],
            },
          ],
        }),
      );
    });

    const toolbars = [...container.querySelectorAll('[data-slot="data-grid-toolbar"]')];
    assert.equal(toolbars.length, 2);

    const completeText = toolbars[0]!.textContent ?? "";
    assert.match(completeText, /Store summary/);
    assert.doesNotMatch(completeText, /\b2 rows\b/);
    assert.equal(
      toolbars[0]!.querySelector('[data-slot="data-grid-title"]')?.textContent,
      "Store summary",
    );

    const truncatedText = toolbars[1]!.textContent ?? "";
    assert.match(truncatedText, /Top stores/);
    assert.match(truncatedText, /Showing 2 of 18 rows/);
  });
});
