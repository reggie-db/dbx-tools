import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { brandUtils } from "../index.ts";

describe("brand context", () => {
  it("fills dbx tools defaults", () => {
    const context = brandUtils.parseBrandContext();

    assert.equal(context.name, "dbx tools");
    assert.equal(context.assets.icon.light, brandUtils.DEFAULT_BRAND_ASSETS.icon.light);
    assert.equal(context.colors.primary, "#1B3139");
    assert.equal(context.colors.primaryHover, "#0E538B");
    assert.equal(context.colors.accent, "#00A972");
    assert.equal(context.colors.chart, undefined);
    assert.equal(context.typography.body, undefined);
    assert.equal(context.density, undefined);
    assert.equal(context.tagline, undefined);
    assert.equal(
      brandUtils.defaultBrandContext.tagline,
      "Practical tools for Databricks builders.",
    );
    assert.equal(context.links.website, "https://dbx.tools");
    assert.equal(context.links.documentation, "https://docs.dbx.tools/");
  });

  it("validates nested overrides and preserves defaults", () => {
    const context = brandUtils.parseBrandContext({
      name: "Example",
      colors: { primary: "#123456" },
      links: { website: "https://example.com" },
    });

    assert.equal(context.name, "Example");
    assert.equal(context.colors.primary, "#123456");
    assert.equal(context.colors.background, "#FFFFFF");
    assert.equal(context.links.website, "https://example.com");
  });

  it("validates optional semantic typography, density, and chart colors", () => {
    const context = brandUtils.parseBrandContext({
      colors: {
        chart: { baseline: "#112233", expected: "#445566", range: "#778899" },
      },
      typography: {
        body: { size: 15, lineHeight: 22, weight: 450 },
        title: { size: 18 },
        caption: { lineHeight: 15 },
      },
      density: { controlHeight: 40, sectionSpacing: 16 },
    });

    assert.equal(context.typography.body?.size, 15);
    assert.equal(context.typography.title?.size, 18);
    assert.equal(context.typography.caption?.lineHeight, 15);
    assert.equal(context.density?.controlHeight, 40);
    assert.equal(context.colors.chart?.range, "#778899");
  });
});
