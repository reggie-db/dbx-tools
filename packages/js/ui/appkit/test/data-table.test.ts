import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, it } from "node:test";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import { Window } from "happy-dom";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

import {
  mergeDataTableColumnOrder,
  readDataTableState,
} from "../src/table/react/data-table-state.ts";
import type { ColumnDef, DataTableProps } from "../src/table/react/data-table.tsx";

// Radix chooses its layout-effect and portal behavior when it is first imported, so the
// component loads after the DOM globals exist.
let DataTable: typeof import("../src/table/react/data-table.tsx").DataTable;
let matchesDataTableDateFilter: typeof import("../src/table/react/data-table.tsx").matchesDataTableDateFilter;

let browser: Window;
let root: Root;
let container: HTMLElement;
const names = [
  "window",
  "document",
  "navigator",
  "Element",
  "HTMLElement",
  "HTMLInputElement",
  "Node",
  "NodeFilter",
  "Event",
  "KeyboardEvent",
  "MouseEvent",
  "PointerEvent",
  "DocumentFragment",
  "CustomEvent",
  "MutationObserver",
  "ResizeObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "IS_REACT_ACT_ENVIRONMENT",
];
const originals = names.map((name) => ({
  name,
  descriptor: Object.getOwnPropertyDescriptor(globalThis, name),
}));

beforeEach(async () => {
  browser = new Window({ url: "https://example.test" });
  for (const name of names) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: name === "IS_REACT_ACT_ENVIRONMENT" ? true : Reflect.get(browser, name),
    });
  }
  ({ DataTable, matchesDataTableDateFilter } = await import("../src/table/react/data-table.tsx"));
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

describe("DataTable", () => {
  it("keeps touch scrolling vertical without disabling desktop overflow or column gestures", async () => {
    const stylesheet = await readFile(new URL("../src/table/styles.css", import.meta.url), "utf8");
    const viewport = stylesheet.match(/\.dbx-data-table__viewport\s*\{(?<rules>[^}]*)\}/)?.groups
      ?.rules;

    assert.ok(viewport);
    assert.match(viewport, /\boverflow:\s*auto;/);
    assert.match(viewport, /\btouch-action:\s*pan-y;/);
    assert.doesNotMatch(viewport, /\boverflow-x:\s*hidden;/);
    assert.match(stylesheet, /\.dbx-data-table__drag-handle\s*\{[^}]*\btouch-action:\s*none;/);
    assert.match(stylesheet, /\.dbx-data-table__resizer\s*\{[^}]*\btouch-action:\s*none;/);
  });

  it("can place reset in the column menu without changing default toolbar and no-menu fallback", () => {
    const render = (options: {
      resetPlacement?: "toolbar" | "column-menu";
      showColumnMenu?: boolean;
      showReset?: boolean;
    }) =>
      renderToStaticMarkup(
        createElement(DataTable<{ name: string }>, {
          id: "reset-placement",
          columns: [{ accessorKey: "name", header: "Task" }],
          data: [{ name: "One" }],
          persistence: false,
          lazy: false,
          ...options,
        }),
      );
    assert.match(render({}), /aria-label="Reset table"/);
    const inMenu = render({ resetPlacement: "column-menu" });
    assert.match(inMenu, /aria-label="Columns"/);
    assert.doesNotMatch(inMenu, /aria-label="Reset table"/);
    assert.match(
      render({ resetPlacement: "column-menu", showColumnMenu: false }),
      /aria-label="Reset table"/,
    );
    assert.doesNotMatch(render({ showReset: false }), /aria-label="Reset table"/);
  });

  it("renders generic columns and rows without lazy batching when requested", () => {
    const columns: ColumnDef<{ id: string; name: string; status: string }>[] = [
      { accessorKey: "name", header: "Name" },
      { accessorKey: "status", header: "Status" },
    ];
    const html = renderToStaticMarkup(
      createElement(DataTable<{ id: string; name: string; status: string }>, {
        id: "test",
        columns,
        data: [{ id: "one", name: "First", status: "Ready" }],
        getRowId: (row: { id: string }) => row.id,
        persistence: false,
        lazy: false,
      }),
    );

    assert.match(html, /aria-label="Data table"/);
    assert.match(html, />1 row</);
    assert.match(html, />Name</);
    assert.match(html, />First</);
    assert.match(html, />Ready</);
  });
});

interface Site {
  id: string;
  state: string | null;
  tags: string[];
  amount: number | string | null;
  region: { code: number };
}

const sites: Site[] = [
  { id: "a", state: "GA", tags: ["fuel", "store"], amount: 1, region: { code: 1 } },
  { id: "b", state: "FL", tags: ["store"], amount: 10, region: { code: 2 } },
  { id: "c", state: "TX", tags: ["ev"], amount: "12", region: { code: 11 } },
  { id: "d", state: "GA-NORTH", tags: ["fuel-ev"], amount: 40, region: { code: 3 } },
  { id: "e", state: null, tags: [], amount: null, region: { code: 4 } },
];
const everySite = ["a", "b", "c", "d", "e"];
const options = (...values: string[]) => values.map((value) => ({ label: value, value }));

const renderSites = (
  props: Omit<Partial<DataTableProps<Site>>, "columns">,
  columns: ColumnDef<Site>[],
) =>
  act(async () =>
    root.render(
      createElement(DataTable<Site>, {
        id: "sites",
        data: sites,
        persistence: false,
        lazy: false,
        ...props,
        columns: [{ accessorKey: "id", header: "ID" }, ...columns],
      }),
    ),
  );
const shownIds = () =>
  [...container.querySelectorAll('[role="cell"][data-column-id="id"]')].map(
    (cell) => cell.textContent,
  );
const openFilter = async (label: string) => {
  const trigger = container.querySelector(`button[aria-label="Filter ${label}"]`);
  assert.ok(trigger);
  await act(async () => {
    trigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
  });
};
const click = async (selector: string, text = "") => {
  const target = [...document.querySelectorAll<HTMLElement>(selector)].find((element) =>
    element.textContent?.includes(text),
  );
  assert.ok(target, `${selector} ${text}`);
  await act(async () => target.click());
};
// Native value set plus input and keyup events, the way React observes a user edit.
const type = async (label: string, value: string) => {
  const input = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  assert.ok(input, label);
  await act(async () => {
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keyup", { key: "0", bubbles: true }));
  });
};

describe("DataTable header filters", () => {
  it("activates focused rows without intercepting nested buttons", async () => {
    const activated: string[] = [];
    await renderSites({ onRowClick: (site) => activated.push(site.id) }, [
      { accessorKey: "state", cell: () => createElement("button", {}, "Edit") },
    ]);
    const row = container.querySelector<HTMLElement>(".dbx-data-table__row")!;
    row.focus();
    for (const target of [row, row.querySelector("button")!]) {
      for (const key of ["Enter", " "]) {
        target.dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }),
        );
      }
    }
    assert.deepEqual(activated, ["a", "a"]);
  });

  it("uses the current column definitions in the visibility menu", async () => {
    await renderSites({}, [{ accessorKey: "state", header: "Old" }]);
    await renderSites({}, [{ accessorKey: "state", header: "New" }]);
    await act(async () => {
      container
        .querySelector('button[aria-label="Columns"]')!
        .dispatchEvent(
          new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
        );
    });
    const labels = [...document.querySelectorAll('[role="menuitemcheckbox"]')].map(
      (item) => item.textContent,
    );
    assert.deepEqual(labels, ["ID", "New"]);
  });

  it("shows rows matching any selected option and restores all rows when reset", async () => {
    await renderSites({}, [
      {
        accessorKey: "state",
        header: "State",
        meta: { headerFilter: { type: "multi-select", options: options("GA", "FL", "TX") } },
      },
    ]);
    await openFilter("State");
    await click('[role="menuitemcheckbox"]', "GA");
    assert.deepEqual(shownIds(), ["a"]);
    await click('[role="menuitemcheckbox"]', "FL");
    assert.deepEqual(shownIds(), ["a", "b"]);
    await click('button[aria-label="Reset State filter"]');
    assert.deepEqual(shownIds(), everySite);
  });

  it("matches whole values in array, numeric, nested, and grouped columns", async () => {
    const columns: ColumnDef<Site>[] = [
      {
        header: "Details",
        columns: [
          {
            accessorKey: "tags",
            header: "Tags",
            cell: ({ row }) => row.original.tags.join(", "),
          },
          { accessorKey: "region.code", header: "Region" },
        ],
      },
    ];
    const headerFilters: DataTableProps<Site>["headerFilters"] = {
      tags: { type: "multi-select", options: options("fuel", "ev") },
      region_code: { type: "multi-select", options: options("1", "2") },
    };
    await renderSites(
      { headerFilters, columnFilters: [{ id: "tags", value: ["fuel", "ev"] }] },
      columns,
    );
    assert.deepEqual(shownIds(), ["a", "c"]);
    await renderSites(
      { headerFilters, columnFilters: [{ id: "region_code", value: ["1", "2"] }] },
      columns,
    );
    assert.deepEqual(shownIds(), ["a", "b"]);
    await renderSites({ headerFilters, columnFilters: [{ id: "tags", value: [] }] }, columns);
    assert.deepEqual(shownIds(), everySite);
  });

  it("treats a number filter as an inclusive minimum and restores all rows when emptied", async () => {
    await renderSites({}, [
      { accessorKey: "amount", header: "Amount", meta: { headerFilter: { type: "number" } } },
    ]);
    await openFilter("Amount");
    await type("Minimum amount", "-0.5");
    assert.ok(document.querySelector<HTMLInputElement>('input[type="number"]')?.checkValidity());
    assert.deepEqual(shownIds(), ["a", "b", "c", "d"]);
    await type("Minimum amount", "10");
    assert.deepEqual(shownIds(), ["b", "c", "d"]);
    await type("Minimum amount", "0");
    assert.deepEqual(shownIds(), ["a", "b", "c", "d"]);
    await type("Minimum amount", "");
    assert.deepEqual(shownIds(), everySite);
    await renderSites({ columnFilters: [{ id: "amount", value: "" }] }, [
      { accessorKey: "amount", header: "Amount", meta: { headerFilter: { type: "number" } } },
    ]);
    assert.deepEqual(shownIds(), everySite);
  });

  it("keeps a filterFn from the column or defaultColumn", async () => {
    const amount: ColumnDef<Site> = {
      accessorKey: "amount",
      header: "Amount",
      meta: { headerFilter: { type: "number" } },
    };
    const columnFilters = [{ id: "amount", value: "10" }];
    const filterFn: ColumnDef<Site>["filterFn"] = (row, columnId, value) =>
      row.getValue(columnId) === Number(value);
    await renderSites({ columnFilters }, [{ ...amount, filterFn }]);
    assert.deepEqual(shownIds(), ["b"]);
    await renderSites({ columnFilters, defaultColumn: { filterFn } }, [amount]);
    assert.deepEqual(shownIds(), ["b"]);
    await openFilter("Amount");
    assert.ok(document.querySelector('input[aria-label="Filter amount"]'));
  });
});

interface Entry {
  id: number;
  kind: string;
}

const entries = (from: number, count: number, kind = "sale"): Entry[] =>
  Array.from({ length: count }, (_, index) => ({ id: from + index, kind }));

describe("DataTable paging", () => {
  const observer = Object.getOwnPropertyDescriptor(globalThis, "IntersectionObserver");
  let observers: Set<IntersectionObserverCallback>;
  let calls: { resolve: () => void; reject: (error: Error) => void }[];

  beforeEach(() => {
    observers = new Set();
    calls = [];
    Object.defineProperty(globalThis, "IntersectionObserver", {
      configurable: true,
      value: class {
        constructor(readonly callback: IntersectionObserverCallback) {}
        observe() {
          observers.add(this.callback);
        }
        disconnect() {
          observers.delete(this.callback);
        }
      },
    });
  });
  afterEach(() => {
    if (observer) Object.defineProperty(globalThis, "IntersectionObserver", observer);
    else Reflect.deleteProperty(globalThis, "IntersectionObserver");
  });

  const onLoadMore = () => new Promise<void>((resolve, reject) => calls.push({ resolve, reject }));
  const renderEntries = (data: Entry[], props: Partial<DataTableProps<Entry>> = {}) =>
    act(async () =>
      root.render(
        createElement(DataTable<Entry>, {
          id: "entries",
          data,
          columns: [
            { accessorKey: "id", header: "ID" },
            { accessorKey: "kind", header: "Kind" },
          ],
          persistence: false,
          hasMore: true,
          onLoadMore,
          ...props,
        }),
      ),
    );
  /** Report the sentinel as near the viewport to every connected observer. */
  const nearEnd = () =>
    act(async () => {
      for (const callback of [...observers]) {
        callback(
          [{ isIntersecting: true } as IntersectionObserverEntry],
          {} as IntersectionObserver,
        );
      }
    });
  const settle = (index: number, error?: Error) =>
    act(async () => (error ? calls[index]!.reject(error) : calls[index]!.resolve()));
  const viewport = () => container.querySelector<HTMLElement>(".dbx-data-table__viewport")!;
  const summary = () => container.querySelector(".dbx-data-table__summary strong")?.textContent;
  const more = () => container.querySelector<HTMLElement>(".dbx-data-table__more button");
  const rowCount = () => container.querySelectorAll('[role="row"]').length - 1;
  const reportedRowCount = () =>
    container.querySelector('[role="table"]')?.getAttribute("aria-rowcount");

  it("reveals held rows, then loads one page at a time and keeps the scroll position", async () => {
    const first = entries(0, 80);
    await renderEntries(first);
    assert.equal(rowCount(), 50);
    await nearEnd();
    assert.equal(rowCount(), 80);
    assert.equal(calls.length, 0);

    await nearEnd();
    assert.equal(calls.length, 1);
    assert.equal(more()?.textContent, "Loading more rows");
    await nearEnd();
    await act(async () => more()!.click());
    assert.equal(calls.length, 1);

    viewport().scrollTop = 900;
    const second = [...first, ...entries(80, 80)];
    await renderEntries(second, { columnFilters: [], sorting: [] });
    await settle(0);
    assert.equal(viewport().scrollTop, 900);
    assert.equal(rowCount(), 80);
    await nearEnd();
    assert.equal(rowCount(), 130);
    await nearEnd();
    await nearEnd();
    assert.equal(calls.length, 2);

    await renderEntries(second, { hasMore: false });
    await settle(1);
    await nearEnd();
    assert.equal(calls.length, 2);
    // The button was clicked above, so it stays to avoid dropping focus.
    assert.equal(more()?.textContent, "All rows loaded");
  });

  it("recognizes rebuilt rows by getRowId and returns to the top for other changes", async () => {
    const getRowId = (row: Entry) => String(row.id);
    await renderEntries(entries(0, 60), { getRowId });
    await nearEnd();
    viewport().scrollTop = 700;
    await renderEntries(entries(0, 120), { getRowId });
    assert.equal(viewport().scrollTop, 700);
    assert.equal(rowCount(), 60);

    await renderEntries(entries(500, 130), { getRowId });
    assert.equal(viewport().scrollTop, 0);
    assert.equal(rowCount(), 50);

    viewport().scrollTop = 300;
    await renderEntries(entries(500, 130), { getRowId, sorting: [{ id: "id", desc: true }] });
    assert.equal(viewport().scrollTop, 0);
  });

  it("ignores a stale failure when the same number of different rows replaces a page", async () => {
    const getRowId = (row: Entry) => String(row.id);
    await renderEntries(entries(0, 10), { getRowId });
    await nearEnd();
    await renderEntries(entries(400, 10), { getRowId });
    await settle(0, new Error("obsolete"));
    assert.doesNotMatch(container.textContent ?? "", /Could not load/);
    await nearEnd();
    assert.equal(calls.length, 2);
  });

  it("does not retry a rejected request when some rows were appended before failure", async () => {
    const data = entries(0, 10);
    await renderEntries(data);
    await nearEnd();
    await renderEntries([...data, ...entries(10, 4)]);
    await settle(0, new Error("partial"));
    await nearEnd();
    assert.equal(calls.length, 1);
    assert.equal(more()?.textContent, "Retry");
  });

  it("waits for a retry after a failed load", async () => {
    const data = entries(0, 10);
    await renderEntries(data);
    await nearEnd();
    await settle(0, new Error("offline"));
    assert.doesNotMatch(container.textContent ?? "", /Loading rows/);
    assert.match(container.textContent ?? "", /Could not load more rows\./);
    await nearEnd();
    assert.equal(calls.length, 1);

    const retry = more()!;
    assert.equal(retry.textContent, "Retry");
    retry.focus();
    await act(async () => retry.click());
    assert.equal(calls.length, 2);
    assert.doesNotMatch(container.textContent ?? "", /Could not load/);
    await renderEntries([...data, ...entries(10, 10)]);
    await settle(1);
    assert.equal(document.activeElement, more());
    await nearEnd();
    assert.equal(calls.length, 3);
  });

  it("offers only the retry after a failed first page and keeps focus after the last page", async () => {
    await renderEntries([]);
    await nearEnd();
    await settle(0, new Error("offline"));
    assert.doesNotMatch(container.textContent ?? "", /No matching rows/);
    const button = more()!;
    button.focus();
    await act(async () => button.click());
    await renderEntries(entries(0, 5), { hasMore: false });
    await settle(1);
    assert.equal(document.activeElement, more());
    assert.equal(more()?.textContent, "All rows loaded");
    await act(async () => more()!.click());
    assert.equal(calls.length, 2);
  });

  it("stops requesting pages that add no visible rows until asked", async () => {
    const data = entries(0, 10);
    const columnFilters = [{ id: "kind", value: "refund" }];
    await renderEntries(data, { columnFilters });
    await nearEnd();
    const next = [...data, ...entries(10, 10)];
    await renderEntries(next, { columnFilters });
    await settle(0);
    await nearEnd();
    assert.equal(calls.length, 1);
    assert.equal(summary(), "0 matching, 20 rows loaded");
    await act(async () => more()!.click());
    assert.equal(calls.length, 2);
  });

  it("ignores a stale result after the view changes and pauses while loading", async () => {
    await renderEntries(entries(0, 20));
    await nearEnd();
    await renderEntries(entries(900, 5), { loading: true });
    await settle(0, new Error("aborted"));
    assert.doesNotMatch(container.textContent ?? "", /Could not load/);
    await nearEnd();
    await act(async () => more()!.click());
    assert.equal(calls.length, 1);
    await renderEntries(entries(900, 6));
    await nearEnd();
    assert.equal(calls.length, 2);
  });

  it("forgets a failure when the rows are replaced but not while a page is loading", async () => {
    await renderEntries(entries(0, 20));
    await nearEnd();
    await renderEntries(entries(0, 20), { loading: true });
    await settle(0, new Error("offline"));
    await renderEntries(entries(0, 20));
    await nearEnd();
    assert.equal(calls.length, 1);
    assert.equal(more()?.textContent, "Retry");

    await renderEntries(entries(0, 20), { loading: true });
    await renderEntries(entries(700, 20));
    await nearEnd();
    assert.equal(calls.length, 2);
  });

  it("loads the first page and works without lazy rendering or IntersectionObserver", async () => {
    await renderEntries([], { lazy: false });
    assert.match(container.textContent ?? "", /Loading rows\./);
    await nearEnd();
    assert.equal(calls.length, 1);
    await renderEntries(entries(0, 70), { lazy: false });
    await settle(0);
    assert.equal(rowCount(), 70);

    Reflect.deleteProperty(globalThis, "IntersectionObserver");
    await renderEntries([]);
    assert.doesNotMatch(container.textContent ?? "", /Loading rows/);
    assert.equal(more()?.textContent, "Load more rows");
    await renderEntries(entries(0, 75));
    assert.equal(rowCount(), 75);
    await act(async () => more()!.click());
    assert.equal(calls.length, 2);
  });

  it("never reports a partial count as the total and can hide the summary", async () => {
    const data = entries(0, 100);
    await renderEntries(data);
    assert.equal(summary(), "100 rows loaded");
    assert.equal(reportedRowCount(), "-1");
    await renderEntries(data, { totalRows: 600_000 });
    assert.equal(summary(), "100 of 600000 rows loaded");
    assert.equal(reportedRowCount(), "600000");
    await renderEntries(data, { hasMore: false, totalRows: 100 });
    assert.equal(summary(), "100 rows");
    assert.equal(reportedRowCount(), "100");
    assert.ok(!more());
    await renderEntries(data, { summary: null });
    assert.equal(summary(), undefined);
    await renderEntries(data, { summary: () => "Custom" });
    assert.equal(summary(), "Custom");
  });
});

describe("readDataTableState", () => {
  it("salvages fields independently and discards unknown keys and missing filter values", async () => {
    const filesystem = new MemoryFileSystem();
    const storage = {
      getItem: () =>
        JSON.stringify({
          columnOrder: false,
          columnSizing: { valid: 20, zero: 0, text: "20" },
          columnFilters: [{ id: "missing" }, { id: "empty", value: null, extra: true }],
          sorting: [{ id: "name", desc: true, extra: true }],
          extra: "ignored",
        }),
      setItem: () => undefined,
      removeItem: () => undefined,
    };
    assert.deepEqual(await readDataTableState(filesystem, "table", storage), {
      columnSizing: { valid: 20 },
      columnFilters: [{ id: "empty", value: null }],
      sorting: [{ id: "name", desc: true }],
    });
    for (const value of ["null", "[]", '"text"', "{invalid"]) {
      const invalidStorage = {
        getItem: () => value,
        setItem: () => undefined,
        removeItem: () => undefined,
      };
      assert.deepEqual(await readDataTableState(filesystem, `table-${value}`, invalidStorage), {});
    }
  });

  it("keeps valid persisted fields and rejects invalid field entries", async () => {
    const filesystem = new MemoryFileSystem();
    const storage = {
      getItem: () =>
        JSON.stringify({
          columnOrder: ["status", 4, "name"],
          columnSizing: { name: 260, broken: -1 },
          columnVisibility: { name: true, status: "yes" },
          sorting: [
            { id: "name", desc: false },
            { id: 4, desc: true },
          ],
          columnFilters: [{ id: "status", value: ["ready"] }, { value: "ignored" }],
        }),
      setItem: () => undefined,
      removeItem: () => undefined,
    };

    assert.deepEqual(await readDataTableState(filesystem, "table", storage), {
      columnFilters: [{ id: "status", value: ["ready"] }],
      columnOrder: ["status", "name"],
      columnSizing: { name: 260 },
      columnVisibility: { name: true },
      sorting: [{ id: "name", desc: false }],
    });
  });
});

describe("mergeDataTableColumnOrder", () => {
  it("drops removed columns and appends new columns", () => {
    assert.deepEqual(
      mergeDataTableColumnOrder(["status", "removed", "name"], ["name", "status", "added"]),
      ["status", "name", "added"],
    );
    assert.deepEqual(
      mergeDataTableColumnOrder(["status", "status", "removed"], ["name", "status", "added"]),
      ["status", "name", "added"],
    );
  });
});

describe("date header filter", () => {
  it("combines inclusive calendar ranges with missing and legacy undated values", () => {
    assert.equal(matchesDataTableDateFilter(null, undefined), true);
    assert.equal(matchesDataTableDateFilter(null, { includeMissing: true }), true);
    assert.equal(
      matchesDataTableDateFilter("2026-12-07T01:00:00Z", { includeMissing: true }),
      false,
    );
    assert.equal(matchesDataTableDateFilter("", { includeMissing: true }), false);
    assert.equal(matchesDataTableDateFilter("", { includeUndated: true }), true);
    const filter = { from: "2026-12-01", to: "2026-12-07", includeMissing: true };
    assert.equal(matchesDataTableDateFilter(null, filter), true);
    assert.equal(
      matchesDataTableDateFilter(new Date(2026, 11, 7, 23, 59, 59).toISOString(), filter),
      true,
    );
    assert.equal(matchesDataTableDateFilter("2026-12-08", filter), false);
    assert.equal(matchesDataTableDateFilter("2026-11-30", filter), false);
    assert.equal(matchesDataTableDateFilter("", filter), false);
  });
});
