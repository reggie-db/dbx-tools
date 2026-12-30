import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { chatLinkSafety } from "../src/react/_link-safety.tsx";

const BASE = "https://app.example.com/chat";
const GLOBALS = ["document", "window"] as const;
let saved: (PropertyDescriptor | undefined)[];

beforeEach(() => {
  saved = GLOBALS.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  for (const name of GLOBALS) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      value: { baseURI: BASE, location: new URL(BASE) },
    });
  }
});
afterEach(() => {
  GLOBALS.forEach((name, index) => {
    const descriptor = saved[index];
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  });
});

describe("chat link handling", () => {
  it("opens app links and confirms other origins without a handler", () => {
    const { onLinkCheck } = chatLinkSafety();
    assert.equal(onLinkCheck("/slides?id=q4"), true);
    assert.equal(onLinkCheck("https://other.example.com/"), false);
  });

  it("gives the host the resolved URL and keeps the default for links it declines", async () => {
    const seen: string[] = [];
    const { onLinkCheck } = chatLinkSafety((url) => {
      seen.push(url.href);
      return url.pathname === "/slides";
    });
    const handled = onLinkCheck("/slides?id=q4");
    assert.ok(handled instanceof Promise, "A handled link neither opens a tab nor asks");
    assert.equal(await Promise.race([handled, Promise.resolve("pending")]), "pending");
    assert.equal(onLinkCheck("/other"), true);
    assert.deepEqual(seen, [
      "https://app.example.com/slides?id=q4",
      "https://app.example.com/other",
    ]);
  });
});
