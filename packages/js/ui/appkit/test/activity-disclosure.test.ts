import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import { Window } from "happy-dom";
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Activity, activityPulseStyle, type ActivityItem } from "../src/react/activity.tsx";
import { RecordPreview } from "../src/react/record-preview.tsx";

let browser: Window;
let root: Root;
let container: HTMLElement;
let reveals: { element: HTMLElement; options?: ScrollIntoViewOptions; text: string | null }[];
const names = [
  "window",
  "document",
  "Element",
  "HTMLElement",
  "Node",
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
beforeEach(() => {
  browser = new Window({ url: "https://example.test" });
  reveals = [];
  Object.defineProperty(browser.HTMLElement.prototype, "scrollIntoView", {
    configurable: true,
    value(this: HTMLElement, options?: ScrollIntoViewOptions) {
      reveals.push({ element: this, options, text: this.textContent });
    },
  });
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
const button = (label: string) => {
  const found = [...container.querySelectorAll("button")].find(
    (element) => element.getAttribute("aria-label") === label || element.textContent === label,
  );
  assert.ok(found, `Missing ${label}`);
  return found;
};
const click = async (element: HTMLElement) => act(async () => element.click());
const thought = (active = true): ActivityItem => ({
  id: "native-thought",
  kind: "thought",
  title: active ? "Reasoning" : "Reasoned",
  status: active ? "running" : "complete",
  defaultOpen: active,
  renderDetails: () => "Native Markdown",
});
const render = async (items: ActivityItem[], active = true) =>
  act(async () =>
    root.render(
      createElement(Activity, {
        items,
        status: active ? "running" : "complete",
        label: "Activity",
      }),
    ),
  );

describe("shared disclosure policy", () => {
  it("reveals a manually expanded row after its details mount without following later updates", async () => {
    await render([thought()]);
    await click(container.querySelector<HTMLElement>('[data-slot="activity-summary"]')!);
    assert.equal(reveals.length, 0, "Automatic reasoning expansion must not move the viewport");
    await click(button("Reasoning"));
    assert.equal(reveals.length, 0, "Collapsing must not move the viewport");
    await click(button("Reasoning"));
    assert.equal(reveals.length, 1);
    assert.equal(reveals[0]!.element.dataset.slot, "activity-item");
    assert.match(reveals[0]!.text ?? "", /Native Markdown/);
    assert.deepEqual(reveals[0]!.options, {
      block: "nearest",
      inline: "nearest",
      behavior: "instant",
    });
    await render([thought()]);
    await render([thought(false)], false);
    assert.equal(reveals.length, 1, "Streaming and lifecycle changes must not reveal again");
    await click(button("Reasoned"));
    assert.equal(reveals.length, 1);
  });

  it("reveals only the manually expanded child rather than its parent", async () => {
    await render(
      [
        {
          id: "parent",
          kind: "call",
          title: "Query",
          status: "complete",
          children: [thought(false)],
        },
      ],
      false,
    );
    await click(container.querySelector<HTMLElement>('[data-slot="activity-summary"]')!);
    await click(button("Query"));
    assert.equal(reveals.length, 1);
    await click(button("Reasoned"));
    assert.equal(reveals.length, 2);
    assert.match(reveals[1]!.text ?? "", /Native Markdown/);
    assert.notEqual(reveals[0]!.element, reveals[1]!.element);
    assert.equal(reveals[0]!.element.contains(reveals[1]!.element), true);
  });

  it("respects manual row/root choices through chunks and native completion", async () => {
    await render([thought()]);
    assert.doesNotMatch(container.textContent ?? "", /Native Markdown/);
    await click(container.querySelector<HTMLElement>('[data-slot="activity-summary"]')!);
    assert.match(container.textContent ?? "", /Native Markdown/);
    await click(button("Reasoning"));
    await render([thought()]);
    assert.doesNotMatch(container.textContent ?? "", /Native Markdown/);
    await click(button("Reasoning"));
    await render([thought(false)], false);
    assert.match(container.textContent ?? "", /Native Markdown/);
    await click(container.querySelector<HTMLElement>('[data-slot="activity-summary"]')!);
    await render([thought()]);
    assert.equal(container.querySelector('[data-slot="activity-viewport"]'), null);
  });
  it("does not open a closed parent for active children and collapses only the automatic thought at completion", async () => {
    const parent = (active: boolean): ActivityItem => ({
      id: "parent",
      kind: "call",
      title: "Query orders",
      status: active ? "running" : "complete",
      children: [thought(active)],
    });
    await render([parent(true)]);
    assert.equal(container.querySelector('[data-slot="activity-viewport"]'), null);
    await click(container.querySelector<HTMLElement>('[data-slot="activity-summary"]')!);
    assert.doesNotMatch(container.textContent ?? "", /Native Markdown/);
    await render([parent(true)]);
    assert.doesNotMatch(container.textContent ?? "", /Native Markdown/);
    await click(button("Query orders"));
    assert.match(container.textContent ?? "", /Native Markdown/);
    await render([parent(false)], false);
    assert.doesNotMatch(container.textContent ?? "", /Native Markdown/);
    assert.ok(container.querySelector('[data-slot="activity-viewport"]'));
    assert.match(container.textContent ?? "", /Reasoned/);
    await render([parent(true)]);
    assert.match(container.textContent ?? "", /Native Markdown/);
    await click(button("Query orders"));
    await render([parent(true)]);
    assert.doesNotMatch(container.textContent ?? "", /Native Markdown/);
  });
  it("inherits expand-all on newly paged rows without realizing unloaded payloads", async () => {
    let mounts = 0;
    const items: ActivityItem[] = Array.from({ length: 1000 }, (_, index) => ({
      id: String(index),
      title: `Event ${index}`,
      kind: "event",
      status: "complete",
      renderDetails: () => {
        mounts++;
        return `Payload ${index}`;
      },
    }));
    await render(items, false);
    assert.equal(mounts, 0);
    await click(button("Expand all activity details"));
    assert.equal(container.querySelectorAll('[data-slot="activity-item"]').length, 40);
    assert.equal(mounts, 40);
    await click(button("Show 40 earlier · 1000 total"));
    assert.equal(container.querySelectorAll('[data-slot="activity-item"]').length, 40);
    assert.equal(mounts, 80);
    await click(button("Collapse all activity details"));
    assert.doesNotMatch(container.textContent ?? "", /Payload/);
    await click(button("Show 40 later"));
    assert.doesNotMatch(container.textContent ?? "", /Payload/);
  });
  it("applies one root choice to nested rows but leaves payloads lazy until opened", async () => {
    let mounts = 0;
    await render(
      [
        {
          id: "parent",
          kind: "call",
          title: "Tool",
          status: "complete",
          getChildren: () => [
            {
              id: "child",
              kind: "thought",
              title: "Thought",
              status: "complete",
              renderDetails: () => {
                mounts++;
                return "Nested content";
              },
            },
          ],
        },
      ],
      false,
    );
    await click(button("Expand all activity details"));
    assert.equal(mounts, 1);
    assert.match(container.textContent ?? "", /Nested content/);
    await click(button("Collapse all activity details"));
    assert.doesNotMatch(container.textContent ?? "", /Nested content/);
  });
  it("keeps independent deterministic pulse properties and static terminal semantics", () => {
    const a = activityPulseStyle("a");
    assert.deepEqual(a, activityPulseStyle("a"));
    assert.notDeepEqual(a, activityPulseStyle("b"));
    assert.ok(parseInt(String(a["--activity-pulse-duration" as keyof typeof a])) >= 1650);
    const delay = (id: string) =>
      parseInt(String(activityPulseStyle(id)["--activity-pulse-delay" as keyof typeof a]));
    assert.ok(Math.abs(delay("tool-tool-0") - delay("tool-tool-1")) > 100);
  });
});

it("uses the existing JSON view state from a minimal payload header", async () => {
  const value = { outer: JSON.stringify({ nested: JSON.stringify({ count: 3 }) }) };
  await act(async () => root.render(createElement(RecordPreview, { value, header: "Input" })));
  assert.equal(container.querySelectorAll('[data-slot="record-preview-header"]').length, 1);
  assert.equal(container.querySelectorAll('[data-slot="record-preview-header"] button').length, 1);
  assert.match(container.textContent ?? "", /Count/);
  await click(button("Show raw JSON"));
  assert.equal(button("Show structured value").getAttribute("aria-pressed"), "true");
  await click(button("Show structured value"));
  assert.match(container.textContent ?? "", /Count/);
});
