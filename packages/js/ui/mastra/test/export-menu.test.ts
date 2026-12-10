import assert from "node:assert/strict";
import { it } from "node:test";
import { Window } from "happy-dom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";

it("checks a failed-turn replay on click and opens its raw-only menu only when available", async () => {
  const browser = new Window({ url: "https://example.test" });
  const names = [
    "window",
    "document",
    "Node",
    "Element",
    "HTMLElement",
    "DocumentFragment",
    "MutationObserver",
    "CustomEvent",
    "Event",
    "MouseEvent",
    "PointerEvent",
    "getComputedStyle",
    "ResizeObserver",
    "requestAnimationFrame",
    "cancelAnimationFrame",
    "IS_REACT_ACT_ENVIRONMENT",
  ];
  const originals = names.map((name) => ({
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
  const { ExportMenu } = await import("../src/react/export-menu.tsx");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  let resolve!: (available: boolean) => void;
  const pending = new Promise<boolean>((done) => {
    resolve = done;
  });
  const checks: AbortSignal[] = [];
  let exports = 0;
  try {
    await act(async () =>
      root.render(
        createElement(ExportMenu, {
          iconOnly: true,
          tooltip: "Export Raw Events",
          onExportRawEvents: () => {
            exports++;
          },
          checkRawEventsAvailable: (signal) => {
            checks.push(signal);
            return pending;
          },
        }),
      ),
    );
    const button = container.querySelector("button");
    assert.ok(button);
    assert.equal(checks.length, 0);
    await act(async () =>
      button.dispatchEvent(
        new PointerEvent("pointerdown", {
          bubbles: true,
          button: 0,
          pointerType: "mouse",
        }),
      ),
    );
    assert.equal(checks.length, 1);
    assert.equal(button.getAttribute("aria-busy"), "true");
    assert.equal(document.querySelector('[role="menu"]'), null);
    await act(async () => resolve(true));
    assert.equal(button.getAttribute("aria-busy"), "false");
    const item = document.querySelector<HTMLElement>('[role="menuitem"]');
    assert.equal(item?.textContent?.trim(), "Raw Events");
    assert.equal(exports, 0);
    await act(async () => item?.click());
    assert.equal(exports, 1);
    for (const outcome of ["missing", "failed"] as const) {
      let finish!: () => void;
      const check = new Promise<boolean>((done, fail) => {
        finish = () =>
          outcome === "missing" ? done(false) : fail(new Error("Replay check failed"));
      });
      await act(async () =>
        root.render(
          createElement(ExportMenu, {
            key: outcome,
            iconOnly: true,
            onExportRawEvents: () => {
              exports++;
            },
            checkRawEventsAvailable: () => check,
          }),
        ),
      );
      const unavailableButton = container.querySelector("button");
      assert.ok(unavailableButton);
      await act(async () =>
        unavailableButton.dispatchEvent(
          new PointerEvent("pointerdown", {
            bubbles: true,
            button: 0,
            pointerType: "mouse",
          }),
        ),
      );
      assert.equal(unavailableButton.getAttribute("aria-busy"), "true");
      await act(async () => finish());
      assert.equal(unavailableButton.getAttribute("aria-busy"), "false");
      assert.equal(unavailableButton.getAttribute("aria-label"), "Raw Events unavailable");
      assert.equal(unavailableButton.getAttribute("data-state"), "closed");
      assert.equal(document.querySelector('[role="menu"]'), null);
      assert.equal(exports, 1);
    }
  } finally {
    await act(async () => root.unmount());
    await browser.happyDOM.close();
    for (const { name, descriptor } of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
