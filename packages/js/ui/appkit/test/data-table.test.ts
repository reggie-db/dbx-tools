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
