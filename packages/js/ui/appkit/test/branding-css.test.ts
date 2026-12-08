import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { defaultBrandContext, parseBrandContext } from "@dbx-tools/shared-core";

import { applyBrandContext, brandCssVariables } from "../src/branding/browser.ts";

const styles = await readFile(new URL("../src/branding/styles.css", import.meta.url), "utf8");
const bridge = await readFile(new URL("../src/branding/brand-bridge.css", import.meta.url), "utf8");

describe("AppKit focus styling", () => {
  it("does not stack custom activity outlines over AppKit focus indicators", async () => {
    const stylesheet = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
    assert.doesNotMatch(stylesheet, /\.dbx-activity[^{}]*:focus-visible\s*\{[^}]*\boutline\s*:/);
  });

  it("replaces stacked AppKit focus halos with one subtle shared ring", async () => {
    const stylesheet = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
    assert.match(
      stylesheet,
      /:focus-visible:not\(:where\(\[data-slot="input-group"\] input, \[data-slot="input-group"\] textarea\)\),\s*\[data-slot="input-group"\]:has\(\[data-slot="input-group-control"\]:focus-visible\)\s*\{\s*outline:\s*none;\s*box-shadow:\s*0 0 0 1px color-mix\(in srgb, var\(--ring\) 68%, transparent\);/,
    );
    assert.doesNotMatch(stylesheet, /:focus-visible\s*\{[^}]*0 0 0 [234]px var\(--ring\)/);
  });

  it("clears pointer focus restored to closed popup triggers", async () => {
    const stylesheet = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
    assert.match(
      stylesheet,
      /\[data-slot="dropdown-menu-trigger"\][\s\S]*\[data-slot="popover-trigger"\][\s\S]*:focus:not\([\s\S]*:focus-visible[\s\S]*\)\s*\{\s*outline:\s*none;\s*box-shadow:\s*none;/,
    );
  });

  it("uses the semantic neutral for unqualified application borders", async () => {
    const stylesheet = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
    assert.match(
      stylesheet,
      /@layer base\s*\{[\s\S]*::file-selector-button\s*\{\s*border-color:\s*color-mix\(in srgb, var\(--border\) 72%, transparent\);/,
    );
    assert.match(
      stylesheet,
      /\[data-slot="dropdown-menu-content"\][\s\S]*border-color:\s*color-mix\(in srgb, var\(--border\) 72%, transparent\);/,
    );
  });

  it("keeps application scrollbars thin and token-colored", async () => {
    const stylesheet = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
    assert.match(stylesheet, /scrollbar-width: thin;/);
    assert.match(stylesheet, /::-webkit-scrollbar \{/);
    assert.match(stylesheet, /var\(--muted-foreground, #737373\)/);
    assert.match(stylesheet, /::-webkit-scrollbar-thumb:hover/);
  });

  it("keeps shared application menus compact", async () => {
    const stylesheet = await readFile(new URL("../src/styles.css", import.meta.url), "utf8");
    assert.match(stylesheet, /\[data-slot="dropdown-menu-content"\]/);
    assert.match(stylesheet, /\[data-slot="context-menu-item"\]/);
    assert.match(stylesheet, /\[data-slot="menubar-sub-trigger"\]/);
    assert.match(stylesheet, /min-height: 1\.75rem;/);
    assert.match(stylesheet, /font-size: 0\.8125rem;/);
    assert.match(
      stylesheet,
      /border-color: color-mix\(in srgb, var\(--border\) 72%, transparent\);/,
    );
    assert.match(stylesheet, /> svg \{\s*width: 0\.75rem;/);
    assert.match(stylesheet, /\[data-slot="dropdown-menu-radio-item"\][\s\S]*width: 0\.375rem;/);
  });

  it("keeps table row focus inset without adding outlines to native control rings", async () => {
    const stylesheet = await readFile(new URL("../src/table/styles.css", import.meta.url), "utf8");
    assert.match(
      stylesheet,
      /\.dbx-data-table__row--interactive:focus-visible\s*\{\s*box-shadow:\s*inset 0 0 0 2px var\(--ring\);/,
    );
    assert.doesNotMatch(
      stylesheet,
      /\.dbx-data-table__[^{}]*:focus-visible\s*\{[^}]*\boutline\s*:/,
    );
  });
});

describe("default brand CSS", () => {
  it("matches the canonical navy, blue, and green palette", () => {
    assert.match(styles, /--brand-color-primary:\s*#1b3139;/);
    assert.match(styles, /--brand-color-primary-hover:\s*#0e538b;/);
    assert.match(styles, /--brand-color-accent:\s*#00a972;/);
    const variables = brandCssVariables(defaultBrandContext);
    assert.equal(variables["--brand-color-primary"], "#1B3139");
    assert.equal(variables["--brand-color-primary-hover"], "#0E538B");
    assert.equal(variables["--brand-color-accent"], "#00A972");
  });

  it("uses a cool menu tint without overriding status semantics", () => {
    assert.match(
      bridge,
      /--accent:\s*color-mix\(in oklab, var\(--brand-color-primary-hover\) 12%,/,
    );
    assert.doesNotMatch(bridge, /^\s*--(?:success|warning|destructive):/m);
  });

  it("lightens brand interaction colors on dark surfaces", () => {
    assert.match(bridge, /:root\.dark\[data-brand\]/);
    assert.match(bridge, /@media \(prefers-color-scheme: dark\)/);
    assert.match(
      bridge,
      /--primary:\s*color-mix\([\s\S]*var\(--brand-color-primary-hover\) 58%,[\s\S]*var\(--foreground\)/,
    );
    assert.match(bridge, /--primary-foreground:\s*var\(--background\);/);
  });

  it("links document and utility typography to the active brand families", () => {
    assert.match(bridge, /--font-sans:\s*var\(--brand-font-sans\);/);
    assert.match(bridge, /--font-mono:\s*var\(--brand-font-mono\);/);
    assert.match(bridge, /font-family:\s*var\(--font-sans\);/);
    const variables = brandCssVariables(
      parseBrandContext({ typography: { sans: "Georgia, serif", mono: "Menlo, monospace" } }),
    );
    assert.equal(variables["--brand-font-sans"], "Georgia, serif");
    assert.equal(variables["--brand-font-mono"], "Menlo, monospace");
    assert.equal(variables["--brand-font-display"], "Georgia, serif");
    assert.equal(
      brandCssVariables(parseBrandContext({ typography: { display: "Display Serif, serif" } }))[
        "--brand-font-display"
      ],
      "Display Serif, serif",
    );
    assert.match(bridge, /:root\[data-brand\]\[data-brand-display\] :is\(h1, h2, h3\)/);
  });

  it("publishes optional semantic type, density, and chart variables", () => {
    const defaults = brandCssVariables(defaultBrandContext);
    assert.equal(defaults["--brand-font-body-size"], undefined);
    assert.equal(defaults["--brand-control-height"], undefined);
    assert.equal(defaults["--brand-chart-baseline"], undefined);

    const variables = brandCssVariables(
      parseBrandContext({
        colors: {
          chart: { baseline: "#112233", expected: "#445566", range: "#778899" },
        },
        typography: { body: { size: 15, lineHeight: 22, weight: 450 } },
        density: { controlHeight: 40, sectionSpacing: 16 },
      }),
    );
    assert.equal(variables["--brand-font-body-size"], "15px");
    assert.equal(variables["--brand-font-body-line-height"], "22px");
    assert.equal(variables["--brand-font-body-weight"], "450");
    assert.equal(variables["--brand-control-height"], "40px");
    assert.equal(variables["--brand-section-spacing"], "16px");
    assert.equal(variables["--brand-chart-baseline"], "#112233");
  });

  it("clears optional variables when the next brand omits them", () => {
    const properties = new Map<string, string>();
    const root = {
      style: {
        setProperty: (name: string, value: string) => properties.set(name, value),
        removeProperty: (name: string) => properties.delete(name),
      },
      setAttribute: () => undefined,
      removeAttribute: () => undefined,
    } as unknown as HTMLElement;
    const configured = parseBrandContext({
      typography: { body: { size: 15 } },
      colors: { chart: { baseline: "#112233", expected: "#445566", range: "#778899" } },
    });

    applyBrandContext(configured, { root, updateTitle: false, updateFavicon: false });
    assert.equal(properties.get("--brand-font-body-size"), "15px");
    assert.equal(properties.get("--brand-chart-baseline"), "#112233");

    applyBrandContext(defaultBrandContext, { root, updateTitle: false, updateFavicon: false });
    assert.equal(properties.has("--brand-font-body-size"), false);
    assert.equal(properties.has("--brand-chart-baseline"), false);
  });
});
