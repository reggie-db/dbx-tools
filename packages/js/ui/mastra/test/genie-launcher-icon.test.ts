import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GenieLauncherIcon } from "../src/react/_genie-launcher-icon.tsx";
import { MastraAssistant } from "../src/react/mastra-assistant.tsx";

describe("Genie launcher icon", () => {
  it("renders the monochrome decorative glyph with theme-aware color", () => {
    const html = renderToStaticMarkup(createElement(GenieLauncherIcon));

    assert.match(html, /data-mastra-assistant-genie-glyph/);
    assert.match(html, /data-mastra-assistant-genie-lamp/);
    assert.match(html, /viewBox="0 0 16 16"/);
    assert.match(html, /fill="currentColor"/);
    assert.match(html, /aria-hidden="true"/);
    assert.doesNotMatch(html, /<text|Genie|Assistant/);
    assert.doesNotMatch(html, /M6\.25 8C6\.25 9\.41469/);
  });

  it("accepts host sizing while retaining current-color theming", () => {
    const html = renderToStaticMarkup(createElement(GenieLauncherIcon, { className: "size-4" }));

    assert.match(html, /class="size-4"/);
    assert.match(html, /fill="currentColor"/);
  });

  it("uses the glyph as the accessible icon-only launcher default", () => {
    const html = renderToStaticMarkup(
      createElement(MastraAssistant, { children: createElement("main", null, "Application") }),
    );

    assert.match(html, /data-mastra-assistant-launcher/);
    assert.match(html, /aria-label="Open assistant"/);
    assert.match(html, /title="Open assistant"/);
    assert.match(html, /data-mastra-assistant-genie-glyph/);
    assert.doesNotMatch(html, />Open assistant</);
  });

  it("preserves a caller-provided launcher icon", () => {
    const html = renderToStaticMarkup(
      createElement(MastraAssistant, {
        children: createElement("main", null, "Application"),
        launcher: { icon: createElement("span", { "data-custom-launcher-icon": true }) },
      }),
    );

    assert.match(html, /data-custom-launcher-icon/);
    assert.doesNotMatch(html, /data-mastra-assistant-genie-glyph/);
  });

  it("keeps the page header mobile-only without close, launcher, resize, or hidden app content", () => {
    const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
    try {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: { innerWidth: 1024, location: { origin: "http://localhost" } },
      });
      const desktopHtml = renderToStaticMarkup(
        createElement(MastraAssistant, {
          mode: "page",
          title: "Workflow assistant",
          children: createElement("main", null, "Application"),
        }),
      );
      assert.doesNotMatch(desktopHtml, /aui_assistant-title/);

      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: { innerWidth: 375, location: { origin: "http://localhost" } },
      });
      const mobileHtml = renderToStaticMarkup(
        createElement(MastraAssistant, {
          mode: "page",
          title: "Workflow assistant",
          children: createElement("main", null, "Application"),
        }),
      );
      // A new conversation has no title, and the assistant's own name is not shown in its place.
      assert.doesNotMatch(mobileHtml, /aui_assistant-title|>Workflow assistant</);
      assert.match(mobileHtml, /aria-label="Workflow assistant"/);
      assert.match(mobileHtml, /aria-hidden="false"/);
      assert.doesNotMatch(
        mobileHtml,
        /Close assistant|data-mastra-assistant-launcher|Resize assistant|>Application<|role="dialog"/,
      );
    } finally {
      if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
      else Reflect.deleteProperty(globalThis, "window");
    }
  });
});
