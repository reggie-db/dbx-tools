import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import {
  mergeDataTableColumnOrder,
  readDataTableState,
} from "../src/table/react/data-table-state.ts";
import { DataTable, type ColumnDef } from "../src/table/react/data-table.tsx";

describe("DataTable", () => {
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
  });
});

import { matchesDataTableDateFilter } from "../src/table/react/data-table.tsx";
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
