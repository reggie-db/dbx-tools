import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { brandUtils } from "../index.ts";

describe("brand context", () => {
  it("preserves display typography and protected brand terminology without changing old defaults", () => {
    const context = brandUtils.parseBrandContext({
      typography: { display: "Georgia, serif" },
      voice: { lexicon: ["dbx.tools", "Lakebase"] },
    });
    assert.equal(context.typography.display, "Georgia, serif");
    assert.deepEqual(context.voice.lexicon, ["dbx.tools", "Lakebase"]);
    assert.equal(brandUtils.parseBrandContext().typography.display, undefined);
    assert.equal(brandUtils.parseBrandContext().voice.lexicon, undefined);
    assert.equal(
      brandUtils.BrandContextSchema.safeParse({ voice: { lexicon: [" "] } }).success,
      false,
    );
    assert.equal(
      brandUtils.BrandContextSchema.safeParse({ voice: { lexicon: Array(201).fill("term") } })
        .success,
      false,
    );
  });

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

  it("keeps verified web-font assets optional and validates their serialized source", () => {
    assert.equal(brandUtils.parseBrandContext().typography.webFont, undefined);
    const webFont = {
      family: "Brand Sans",
      url: "https://assets.example.com/brand.woff2",
      format: "woff2",
    } as const;
    const input = { typography: { sans: '"Brand Sans", Arial, sans-serif', webFont } };
    assert.deepEqual(brandUtils.parseBrandContext(input).typography.webFont, webFont);
    const embedded = {
      ...webFont,
      url: `data:font/woff2;base64,${Buffer.from("wOF2font").toString("base64")}`,
    } as const;
    assert.deepEqual(
      brandUtils.parseBrandContext({ typography: { webFont: embedded } }).typography.webFont,
      embedded,
    );
    for (const override of [
      { url: "javascript:alert(1)" },
      { url: "http://assets.example.com/brand.woff2" },
      { url: "not a URL" },
      { url: "https://assets.example.com/font.woff2){}" },
      { family: "Brand'; } </style>" },
      { format: "css" },
      { unknown: true },
    ]) {
      assert.equal(
        brandUtils.BrandContextSchema.safeParse({
          typography: { webFont: { ...webFont, ...override } },
        }).success,
        false,
      );
    }
    assert.equal(
      brandUtils.BrandContextSchema.safeParse({
        typography: { webFont: { ...embedded, format: "truetype" } },
      }).success,
      false,
    );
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
