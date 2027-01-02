import assert from "node:assert/strict";
import { it } from "node:test";
import { Window } from "happy-dom";
import { act, createElement, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import type { ModelSelector as ModelSelectorComponent } from "../src/react/model-selector.tsx";

it("groups AI Decide as its own family and adds models from a custom trigger", async () => {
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
  const { ModelSelector } = await import("../src/react/model-selector.tsx");
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const chosen: string[] = [];
  const models = [
    { name: "ai-decide-auto", displayName: "AI Decide - Auto", family: "ai-decide" },
    { name: "ai-decide-fast", displayName: "AI Decide - Fast", family: "ai-decide" },
    { name: "ergo", displayName: "Amazon Ergo", family: "ergo" },
    { name: "gpt-oss-120b", displayName: "GPT OSS 120B", family: "gpt-oss" },
    { name: "gpt-oss-20b", displayName: "GPT OSS 20B", family: "gpt-oss" },
    { name: "glm-5-2", displayName: "GLM 5.2", family: "glm" },
    { name: "glm-5-3", displayName: "GLM 5.3", family: "glm" },
    { name: "mystery-a" },
    { name: "mystery-b" },
  ];
  const open = async (props: Partial<ComponentProps<typeof ModelSelectorComponent>> = {}) => {
    await act(async () =>
      root.render(
        createElement(ModelSelector, {
          key: crypto.randomUUID(),
          models,
          onModelChange: (model) => chosen.push(model),
          ...props,
        }),
      ),
    );
    const button = container.querySelector("button");
    assert.ok(button);
    await act(async () =>
      button.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }),
      ),
    );
    const menu = document.querySelector<HTMLElement>('[role="menu"]');
    assert.ok(menu);
    return { button, menu };
  };
  const choices = (menu: HTMLElement) =>
    [...menu.querySelectorAll<HTMLElement>('[role="menuitem"], [role="menuitemradio"]')].map(
      (element) => element.textContent?.trim(),
    );
  try {
    assert.deepEqual(choices((await open()).menu), [
      "Default",
      "AI Decide2",
      "Amazon Ergo",
      "GPT OSS2",
      "GLM2",
      "Other2",
    ]);

    const { button, menu } = await open({
      showDefault: false,
      trigger: createElement("button", { type: "button", "aria-label": "Add model" }),
    });
    assert.equal(button.getAttribute("aria-label"), "Add model");
    assert.deepEqual(choices(menu), ["AI Decide2", "Amazon Ergo", "GPT OSS2", "GLM2", "Other2"]);
    await act(async () => menu.querySelector<HTMLElement>('[role="menuitem"]')?.click());
    assert.deepEqual(choices(menu), ["Models", "AI Decide - Auto", "AI Decide - Fast"]);
    await act(async () => menu.querySelectorAll<HTMLElement>('[role="menuitemradio"]')[1]?.click());
    assert.deepEqual(chosen, ["ai-decide-fast"]);
  } finally {
    await act(async () => root.unmount());
    await browser.happyDOM.close();
    for (const { name, descriptor } of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  }
});
