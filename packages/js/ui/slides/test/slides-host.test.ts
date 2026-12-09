import { afterEach, describe, expect, it, mock } from "bun:test";
import * as appkitUi from "@databricks/appkit-ui/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

mock.module("@databricks/appkit-ui/react", () => ({
  ...appkitUi,
  usePluginClientConfig: () => ({
    basePath: "/api/slides",
    serviceUrl: "/api/slides/host/",
  }),
}));
const { SlidesHost, slidesFrameMode } = await import("../index.ts");
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");

afterEach(() => {
  if (originalWindow) Object.defineProperty(globalThis, "window", originalWindow);
  else Reflect.deleteProperty(globalThis, "window");
});

describe("slides iframe mode", () => {
  it("uses the editor on wider screens", () => {
    expect(slidesFrameMode(false)).toBe("editor");
  });

  it("uses only the viewer on mobile", () => {
    expect(slidesFrameMode(true)).toBe("viewer");
  });

  it.each([true, false])(
    "hides controls and frame behind an accessible loading state (%s)",
    (mobile) => {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: {
          matchMedia: (query: string) => {
            expect(query).toBe("(max-width: 767px)");
            return { matches: mobile };
          },
        },
      });
      const html = renderToStaticMarkup(createElement(SlidesHost));
      expect(html).toContain('role="status"');
      expect(html).toContain('aria-busy="true"');
      expect(html.includes('aria-label="Slides"')).toBe(false);
      expect(html.includes('aria-label="Refresh slides"')).toBe(false);
      expect(html.includes("<iframe")).toBe(false);
    },
  );
});
