import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { observeVisualViewportFrame } from "../src/react/_visual-viewport-frame.ts";

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0).reverse()) cleanup();
});

function fixture(withViewport = true) {
  const properties = new Map<string, string>();
  const timers = new Map<number, () => void>();
  let nextTimer = 1;
  let layoutReads = 0;
  class TestElement extends EventTarget {
    matches(selector: string): boolean {
      return selector === ".composer";
    }
  }
  const input = new TestElement();
  const viewport = Object.assign(new EventTarget(), {
    pageTop: 0,
    pageLeft: 0,
    width: 390,
    height: 844,
  });
  const document = Object.assign(new EventTarget(), { activeElement: null as TestElement | null });
  const navigator = { maxTouchPoints: 1 };
  const window = Object.assign(new EventTarget(), {
    innerWidth: 390,
    innerHeight: 844,
    scrollX: 0,
    scrollY: 0,
    visualViewport: withViewport ? viewport : null,
    clearTimeout: (timer: number) => timers.delete(timer),
    setTimeout: (callback: () => void) => {
      const timer = nextTimer++;
      timers.set(timer, callback);
      return timer;
    },
  });
  const frame = {
    dataset: {} as Record<string, string>,
    style: { setProperty: (key: string, value: string) => properties.set(key, value) },
    get offsetHeight() {
      layoutReads++;
      return 844;
    },
  };
  for (const [key, value] of Object.entries({
    window,
    document,
    navigator,
    Element: TestElement,
  })) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    cleanups.push(() => {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  const focus = (eventName: "focusin" | "focusout", target: EventTarget = input) => {
    const event = new Event(eventName);
    Object.defineProperty(event, "target", { value: target });
    document.dispatchEvent(event);
  };
  const stop = observeVisualViewportFrame(frame as unknown as HTMLElement, ".composer");
  cleanups.push(stop);
  return {
    frame,
    input,
    viewport,
    window,
    document,
    navigator,
    properties,
    timers,
    focus,
    stop,
    layoutReads: () => layoutReads,
  };
}

describe("visual viewport application frame", () => {
  it("initializes the complete frame and synchronously follows keyboard resize and pan", () => {
    const view = fixture();
    assert.deepEqual(Object.fromEntries(view.properties), {
      "--appkit-viewport-top": "0px",
      "--appkit-viewport-left": "0px",
      "--appkit-viewport-width": "390px",
      "--appkit-viewport-height": "844px",
    });
    Object.assign(view.viewport, { pageTop: 84, pageLeft: 12, width: 375, height: 464 });
    view.viewport.dispatchEvent(new Event("resize"));
    assert.equal(view.properties.get("--appkit-viewport-height"), "464px");
    assert.equal(view.properties.get("--appkit-viewport-width"), "375px");
    assert.equal(view.properties.get("--appkit-viewport-top"), "84px");
    assert.equal(view.properties.get("--appkit-viewport-left"), "12px");
    assert.equal(view.frame.dataset.keyboardOpen, "true");
    view.viewport.pageTop = 99;
    view.viewport.dispatchEvent(new Event("scroll"));
    assert.equal(view.properties.get("--appkit-viewport-top"), "99px");
    view.viewport.pageTop = 110;
    view.viewport.dispatchEvent(new Event("scrollend"));
    assert.equal(view.properties.get("--appkit-viewport-top"), "110px");
  });

  it("anticipates a touch keyboard on composer focus but not desktop input focus", () => {
    const view = fixture();
    view.document.activeElement = view.input;
    view.focus("focusin");
    assert.equal(view.frame.dataset.keyboardOpen, "true");
    view.navigator.maxTouchPoints = 0;
    view.focus("focusin");
    assert.equal(view.frame.dataset.keyboardOpen, undefined);
  });

  it("animates keyboard closure and clears closing state when the viewport is restored", () => {
    const view = fixture();
    view.viewport.height = 464;
    view.viewport.dispatchEvent(new Event("resize"));
    view.focus("focusout");
    assert.equal(view.frame.dataset.keyboardClosing, "true");
    assert.equal(view.properties.get("--appkit-keyboard-close-duration"), "460ms");
    assert.equal(view.properties.get("--appkit-viewport-height"), "844px");
    assert.equal(view.layoutReads(), 1);
    assert.equal(view.timers.size, 1);
    view.viewport.height = 844;
    view.viewport.dispatchEvent(new Event("resize"));
    assert.equal(view.frame.dataset.keyboardOpen, undefined);
    assert.equal(view.frame.dataset.keyboardClosing, undefined);
    assert.equal(view.timers.size, 0);
  });

  it("bounds close animation when Safari omits a restoration event", () => {
    const view = fixture();
    view.viewport.height = 464;
    view.focus("focusout");
    const close = [...view.timers.values()][0];
    assert.ok(close);
    close();
    assert.equal(view.frame.dataset.keyboardClosing, undefined);
    assert.equal(view.timers.size, 0);
  });

  it("does not animate unrelated focus events or a closed keyboard", () => {
    const view = fixture();
    view.focus("focusout");
    view.viewport.height = 464;
    view.focus("focusout", new EventTarget());
    assert.equal(view.frame.dataset.keyboardClosing, undefined);
    assert.equal(view.timers.size, 0);
  });

  it("falls back to window dimensions and scroll coordinates without VisualViewport", () => {
    const view = fixture(false);
    Object.assign(view.window, { innerWidth: 800, innerHeight: 600, scrollX: 6, scrollY: 44 });
    view.window.dispatchEvent(new Event("resize"));
    assert.equal(view.properties.get("--appkit-viewport-width"), "800px");
    assert.equal(view.properties.get("--appkit-viewport-height"), "600px");
    assert.equal(view.properties.get("--appkit-viewport-left"), "6px");
    view.window.scrollY = 76;
    view.window.dispatchEvent(new Event("scroll"));
    assert.equal(view.properties.get("--appkit-viewport-top"), "76px");
  });

  it("removes every viewport, window, focus listener and close timer on cleanup", () => {
    const view = fixture();
    view.viewport.height = 464;
    view.focus("focusout");
    view.stop();
    assert.equal(view.timers.size, 0);
    const before = new Map(view.properties);
    view.viewport.height = 400;
    view.window.innerHeight = 600;
    view.document.activeElement = view.input;
    for (const eventName of ["resize", "scroll", "scrollend"]) {
      view.viewport.dispatchEvent(new Event(eventName));
      view.window.dispatchEvent(new Event(eventName));
    }
    view.focus("focusin");
    view.focus("focusout");
    assert.deepEqual(view.properties, before);
    assert.equal(view.frame.dataset.keyboardClosing, undefined);
  });
});
