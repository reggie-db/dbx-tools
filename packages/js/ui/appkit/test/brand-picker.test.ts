import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseBrandContext } from "@dbx-tools/shared-core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BrandPicker } from "../src/react/brand-picker.tsx";

describe("BrandPicker typography", () => {
  it("exposes both configured font stacks for editing", () => {
    const html = renderToStaticMarkup(
      createElement(BrandPicker, {
        value: parseBrandContext({
          typography: { sans: "Georgia, serif", mono: "Menlo, monospace" },
        }),
        onChange: () => undefined,
        showAssets: false,
      }),
    );
    assert.match(html, /aria-label="Typography"/);
    assert.match(html, />Text font<\/label>/);
    assert.match(html, /value="Georgia, serif"/);
    assert.match(html, />Code font<\/label>/);
    assert.match(html, /value="Menlo, monospace"/);
  });
});
