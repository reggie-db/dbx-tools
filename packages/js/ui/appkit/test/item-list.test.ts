import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { Window } from "happy-dom";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { ItemListItem } from "../src/react/item-list.tsx";

// Radix chooses its layout-effect and portal behavior when it is first imported, so the
// components load after the DOM globals exist.
let ColorField: typeof import("../src/react/form-fields.tsx").ColorField;
let FormSection: typeof import("../src/react/form-fields.tsx").FormSection;
let TextField: typeof import("../src/react/form-fields.tsx").TextField;
let isHexColor: typeof import("../src/react/form-fields.tsx").isHexColor;
let InlineRenameInput: typeof import("../src/react/inline-rename.tsx").InlineRenameInput;
let ItemList: typeof import("../src/react/item-list.tsx").ItemList;
let matchesItemQuery: typeof import("../src/react/item-list.tsx").matchesItemQuery;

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
  ({ ColorField, FormSection, TextField, isHexColor } =
    await import("../src/react/form-fields.tsx"));
  ({ InlineRenameInput } = await import("../src/react/inline-rename.tsx"));
  ({ ItemList, matchesItemQuery } = await import("../src/react/item-list.tsx"));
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

const render = (element: Parameters<Root["render"]>[0]) => act(async () => root.render(element));
const field = (label: string) =>
  container.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
// Native value set plus input event, the way React observes a user edit.
const type = (input: HTMLInputElement, value: string) =>
  act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      browser.HTMLInputElement.prototype,
      "value",
    )!.set!;
    input.focus();
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keyup", { key: "a", bubbles: true }));
  });
const press = (target: Element, key: string) =>
  act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
const click = (target: Element) =>
  act(async () => {
    target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
const titles = () =>
  [...container.querySelectorAll("[data-slot=item-list-select]")].map(
    (row) => row.querySelector("span span")?.textContent,
  );

const decks: ItemListItem[] = [
  { id: "q4", title: "Q4 Business Review", description: "18 slides" },
  { id: "pitch", title: "Lakebase customer pitch" },
  { id: "price", title: "Pricing proposal" },
];

describe("InlineRenameInput", () => {
  it("commits a changed name once on Enter and ignores the blur that follows", async () => {
    const commits: string[] = [];
    let cancels = 0;
    await render(
      createElement(InlineRenameInput, {
        value: "Old",
        label: "Name",
        onCommit: (name) => commits.push(name),
        onCancel: () => (cancels += 1),
      }),
    );
    const input = field("Name")!;
    await type(input, "  New name  ");
    await press(input, "Enter");
    await act(async () => input.dispatchEvent(new Event("blur", { bubbles: false })));
    assert.deepEqual(commits, ["New name"]);
    assert.equal(cancels, 0);
  });

  it("cancels on Escape, an unchanged name, and an empty name", async () => {
    const commits: string[] = [];
    let cancels = 0;
    const props = {
      value: "Old",
      label: "Name",
      onCommit: (name: string) => commits.push(name),
      onCancel: () => (cancels += 1),
    };
    await render(createElement(InlineRenameInput, props));
    await press(field("Name")!, "Escape");
    await render(createElement(InlineRenameInput, { ...props, key: "same" }));
    await press(field("Name")!, "Enter");
    await render(createElement(InlineRenameInput, { ...props, key: "empty" }));
    await type(field("Name")!, "   ");
    await press(field("Name")!, "Enter");
    assert.deepEqual(commits, []);
    assert.equal(cancels, 3);
  });

  it("commits an unchanged suggestion on Enter only when allowed", async () => {
    const commits: string[] = [];
    await render(
      createElement(InlineRenameInput, {
        value: "Untitled",
        label: "Name",
        allowUnchanged: true,
        onCommit: (name) => commits.push(name),
        onCancel: () => undefined,
      }),
    );
    await press(field("Name")!, "Enter");
    assert.deepEqual(commits, ["Untitled"]);
  });
});

describe("ItemList", () => {
  it("filters by title and offers a way out of an empty result", async () => {
    await render(createElement(ItemList, { items: decks, label: "Decks" }));
    assert.deepEqual(
      titles(),
      decks.map((deck) => deck.title),
    );
    const search = container.querySelector<HTMLInputElement>("[data-slot=item-list-search]")!;
    await type(search, "PRIC");
    assert.deepEqual(titles(), ["Pricing proposal"]);
    await type(search, "zzz");
    assert.match(container.textContent ?? "", /No matches for/);
    const clear = [...container.querySelectorAll("button")].find(
      (button) => button.textContent === "Clear search",
    )!;
    await click(clear);
    assert.equal(titles().length, 3);
    assert.ok(matchesItemQuery(decks[0]!, " q4 "));
  });

  it("marks the current item, reports selection, and blocks the pending row", async () => {
    const selected: string[] = [];
    await render(
      createElement(ItemList, {
        items: decks,
        label: "Decks",
        activeId: "q4",
        pendingId: "pitch",
        onSelect: (item: ItemListItem) => selected.push(item.id),
      }),
    );
    const rows = [...container.querySelectorAll<HTMLButtonElement>("[data-slot=item-list-select]")];
    assert.equal(rows[0]!.getAttribute("aria-current"), "true");
    assert.equal(rows[1]!.disabled, true);
    await click(rows[2]!);
    await click(rows[1]!);
    assert.deepEqual(selected, ["price"]);
  });

  it("renames in place with F2 and reports the new name", async () => {
    const renamed: Array<[string, string]> = [];
    await render(
      createElement(ItemList, {
        items: decks,
        label: "Decks",
        onRename: (item: ItemListItem, name: string) => renamed.push([item.id, name]),
      }),
    );
    const first = container.querySelector<HTMLElement>("[data-slot=item-list-select]")!;
    await press(first, "F2");
    const input = field("Name of Q4 Business Review")!;
    assert.ok(input);
    await type(input, "Q4 review");
    await press(input, "Enter");
    assert.deepEqual(renamed, [["q4", "Q4 review"]]);
    assert.equal(field("Name of Q4 Business Review"), null);
  });

  it("creates with a suggested name and cancels without side effects", async () => {
    const created: string[] = [];
    await render(
      createElement(ItemList, {
        items: decks,
        label: "Decks",
        onCreate: (name: string) => created.push(name),
        createLabel: "New presentation",
        createDefaultName: "Untitled presentation",
      }),
    );
    const open = () =>
      [...container.querySelectorAll("button")].find(
        (button) => button.textContent === "New presentation",
      )!;
    await click(open());
    await press(field("New presentation")!, "Escape");
    assert.deepEqual(created, []);
    await click(open());
    await press(field("New presentation")!, "Enter");
    assert.deepEqual(created, ["Untitled presentation"]);
  });

  it("hides creation while searching and shows the empty message with no items", async () => {
    await render(
      createElement(ItemList, {
        items: [],
        label: "Decks",
        onCreate: () => undefined,
        createLabel: "New presentation",
        empty: "No presentations yet.",
      }),
    );
    assert.match(container.textContent ?? "", /No presentations yet\./);
    await render(
      createElement(ItemList, {
        items: decks,
        label: "Decks",
        onCreate: () => undefined,
        createLabel: "New presentation",
      }),
    );
    const search = container.querySelector<HTMLInputElement>("[data-slot=item-list-search]")!;
    await type(search, "pitch");
    assert.doesNotMatch(container.textContent ?? "", /New presentation/);
  });

  it("moves focus between rows with the arrow keys", async () => {
    await render(
      createElement(ItemList, { items: decks, label: "Decks", onSelect: () => undefined }),
    );
    const rows = [...container.querySelectorAll<HTMLElement>("[data-slot=item-list-select]")];
    rows[0]!.focus();
    await press(rows[0]!, "ArrowDown");
    assert.equal(document.activeElement, rows[1]);
    await press(rows[1]!, "ArrowUp");
    assert.equal(document.activeElement, rows[0]);
    await press(rows[0]!, "ArrowUp");
    assert.equal(document.activeElement, container.querySelector("[data-slot=item-list-search]"));
  });
});

describe("form fields", () => {
  it("labels fields and forwards edits", async () => {
    const edits: string[] = [];
    await render(
      createElement(FormSection, {
        title: "Identity",
        description: "Used by navigation.",
        separated: true,
        children: [
          createElement(TextField, {
            key: "name",
            label: "Name",
            value: "Acme",
            verbatim: true,
            onChange: (value: string) => edits.push(value),
          }),
          createElement(ColorField, {
            key: "primary",
            label: "Primary",
            value: "#12",
            fallback: "#112233",
            onChange: (value: string) => edits.push(value),
          }),
        ],
      }),
    );
    const name = container.querySelector<HTMLInputElement>("input[value=Acme]")!;
    assert.equal(name.getAttribute("spellcheck"), "false");
    assert.equal(container.querySelector("label")?.textContent, "Name");
    assert.equal(
      container.querySelector<HTMLInputElement>('input[type="color"]')!.value,
      "#112233",
    );
    await type(name, "Acme Corp");
    assert.deepEqual(edits, ["Acme Corp"]);
    assert.equal(isHexColor("#abc"), true);
    assert.equal(isHexColor("#abcd"), false);
  });
});

describe("row menu", () => {
  const openMenu = async () => {
    const trigger = container.querySelector<HTMLElement>(
      '[aria-label="Actions for Pricing proposal"]',
    )!;
    await act(async () =>
      trigger.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }),
      ),
    );
  };
  const menuItem = (name: string) =>
    [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent === name,
    );

  it("renames from the menu and requires a second selection for confirmed actions", async () => {
    const renamed: string[] = [];
    const removed: string[] = [];
    await render(
      createElement(ItemList, {
        items: decks,
        label: "Decks",
        onRename: (item: ItemListItem, name: string) => renamed.push(`${item.id}:${name}`),
        actions: (item: ItemListItem) => [
          {
            id: "remove",
            label: "Delete forever",
            confirmLabel: "Confirm delete forever",
            destructive: true,
            onSelect: () => removed.push(item.id),
          },
        ],
      }),
    );
    await openMenu();
    assert.ok(menuItem("Rename"));
    await click(menuItem("Delete forever")!);
    assert.deepEqual(removed, []);
    assert.ok(menuItem("Confirm delete forever"));
    await click(menuItem("Confirm delete forever")!);
    assert.deepEqual(removed, ["price"]);

    await openMenu();
    await click(menuItem("Rename")!);
    const input = field("Name of Pricing proposal")!;
    await type(input, "Pricing v2");
    await press(input, "Enter");
    assert.deepEqual(renamed, ["price:Pricing v2"]);
  });
});
