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

const lightAppearance = {
  page: { fill: "#FFFFFF", foreground: "#102A43" },
  surface: { fill: "#F5F7FA", foreground: "#102A43" },
  muted: { fill: "#E9EEF3", foreground: "#52667A" },
  border: "#D8E0E8",
  focus: "#0B5CAD",
  primary: {
    fill: "#102A43",
    foreground: "#FFFFFF",
    hover: { fill: "#0B5CAD", foreground: "#FFFFFF" },
  },
  accent: { fill: "#E3EEFB", foreground: "#102A43" },
} as const;

const darkAppearance = {
  page: { fill: "#0B1620", foreground: "#F2F5F8" },
  surface: { fill: "#132331", foreground: "#F2F5F8" },
  muted: { fill: "#1B2E3E", foreground: "#A9B8C6" },
  border: "#2A3F52",
  focus: "#7FB2EE",
} as const;

const sha256 = "a".repeat(64);

describe("extended brand contracts", () => {
  it("keeps version-1 packages and defaults unchanged", () => {
    const legacy = {
      schemaVersion: "1",
      name: "Legacy",
      assets: {
        icon: { light: "https://legacy.example/icon.svg", dark: "https://legacy.example/dark.svg" },
        logo: { light: "https://legacy.example/logo.svg", onPrimary: "backed" },
        favicon: "https://legacy.example/favicon.ico",
      },
      colors: { chart: { baseline: "#112233", expected: "#445566", range: "#778899" } },
      typography: {
        webFont: { family: "Legacy Sans", url: "https://legacy.example/a.woff2", format: "woff2" },
      },
    } as const;
    const context = brandUtils.parseBrandContext(legacy);
    assert.deepEqual(context.colors.chart, legacy.colors.chart);
    assert.equal(context.colors.appearances, undefined);
    assert.equal(context.typography.faces, undefined);
    assert.equal(context.assets.icon.availability, undefined);
    assert.deepEqual(brandUtils.brandFontLoads(context.typography), [
      { family: "Legacy Sans", url: "https://legacy.example/a.woff2", format: "woff2" },
    ]);
    assert.deepEqual(brandUtils.selectBrandAsset(context.assets.logo, "dark"), {
      source: "https://legacy.example/logo.svg",
      fallback: true,
    });
    assert.deepEqual(brandUtils.parseBrandContext(), brandUtils.parseBrandContext({}));
  });

  it("requires complete appearance groups and keeps omitted groups absent", () => {
    const context = brandUtils.parseBrandContext({
      colors: { appearances: { light: lightAppearance } },
    });
    assert.deepEqual(context.colors.appearances?.light, lightAppearance);
    assert.equal(context.colors.appearances?.dark, undefined);
    assert.deepEqual(
      brandUtils.parseBrandContext({
        colors: { appearances: { light: lightAppearance, dark: darkAppearance } },
      }).colors.appearances?.dark,
      darkAppearance,
    );
    const { focus: _focus, ...withoutFocus } = darkAppearance;
    for (const appearances of [
      {},
      { dark: withoutFocus },
      { dark: { ...darkAppearance, page: { fill: "#000000" } } },
      { dark: { ...darkAppearance, primary: { fill: "#123456" } } },
      {
        light: {
          ...lightAppearance,
          primary: { ...lightAppearance.primary, hover: { fill: "#123456" } },
        },
      },
      { light: { ...lightAppearance, border: "navy" } },
      { light: { ...lightAppearance, extra: "#FFFFFF" } },
      { system: lightAppearance },
    ]) {
      assert.equal(
        brandUtils.BrandContextSchema.safeParse({ colors: { appearances } }).success,
        false,
        JSON.stringify(appearances),
      );
    }
  });

  it("distinguishes verified, missing, rejected, and generated asset variants", () => {
    const verified = {
      light: "https://acme.example/icon.svg",
      dark: "https://acme.example/icon-dark.svg",
      availability: {
        light: {
          status: "verified",
          source: "https://acme.example/icon.svg",
          page: "https://acme.example/",
        },
        dark: { status: "verified", source: "https://acme.example/icon-dark.svg" },
      },
    } as const;
    assert.deepEqual(brandUtils.BrandAssetSetSchema.parse(verified), verified);
    const missing = {
      light: "https://acme.example/icon.svg",
      availability: { light: { status: "verified" }, dark: { status: "absent" } },
    } as const;
    const parsed = brandUtils.BrandAssetSetSchema.parse(missing);
    assert.deepEqual(brandUtils.selectBrandAsset(parsed, "dark"), {
      source: "https://acme.example/icon.svg",
      fallback: true,
      status: "absent",
    });
    assert.equal(
      brandUtils.BrandAssetSetSchema.safeParse({
        ...missing,
        availability: { light: { status: "generated" }, dark: { status: "rejected" } },
      }).success,
      true,
    );
    for (const availability of [
      { light: { status: "absent" }, dark: { status: "absent" } },
      { light: { status: "verified" }, dark: { status: "verified" } },
      { light: { status: "verified" } },
      { light: { status: "copied" }, dark: { status: "absent" } },
    ]) {
      assert.equal(
        brandUtils.BrandAssetSetSchema.safeParse({ light: missing.light, availability }).success,
        false,
        JSON.stringify(availability),
      );
    }
    assert.equal(
      brandUtils.BrandAssetSetSchema.safeParse({
        ...verified,
        availability: { ...verified.availability, dark: { status: "absent" } },
      }).success,
      false,
    );
  });

  it("validates bounded font faces and makes them authoritative over webFont", () => {
    const remote = {
      family: "Brand Sans",
      url: "https://assets.example.com/brand-400.woff2",
      format: "woff2",
      weight: 400,
      style: "normal",
      sha256,
      embedding: { permission: "unknown" },
    } as const;
    const embedded = {
      family: "Brand Sans",
      url: `data:font/woff2;base64,${Buffer.from("wOF2font").toString("base64")}`,
      format: "woff2",
      weight: { min: 100, max: 900 },
      style: "italic",
      sha256,
      source: "https://assets.example.com/brand-italic.woff2",
      embedding: { permission: "permitted", evidence: "https://assets.example.com/OFL.txt" },
    } as const;
    const typography = brandUtils.parseBrandContext({
      typography: {
        webFont: { family: "Old", url: "https://assets.example.com/old.woff2", format: "woff2" },
        faces: [remote, embedded],
      },
    }).typography;
    assert.deepEqual(typography.faces, [remote, embedded]);
    assert.deepEqual(brandUtils.brandFontLoads(typography), [
      {
        family: "Brand Sans",
        url: remote.url,
        format: "woff2",
        weight: "400",
        style: "normal",
        sha256,
      },
      {
        family: "Brand Sans",
        url: embedded.url,
        format: "woff2",
        weight: "100 900",
        style: "italic",
        sha256,
      },
    ]);
    for (const faces of [
      [],
      [remote, remote],
      [{ ...remote, sha256: "ABC" }],
      [{ ...remote, weight: 950 }],
      [{ ...remote, weight: { min: 700, max: 300 } }],
      [{ ...remote, style: "slanted" }],
      [{ ...remote, embedding: { permission: "maybe" } }],
      [{ ...embedded, embedding: { permission: "unknown" } }],
      [{ ...embedded, source: undefined }],
      [{ ...embedded, format: "truetype" }],
      [{ ...remote, url: "http://assets.example.com/brand.woff2" }],
      Array.from({ length: brandUtils.MAX_BRAND_FONT_FACES + 1 }, (_, index) => ({
        ...remote,
        weight: 100 + index * 50,
      })),
    ]) {
      assert.equal(
        brandUtils.BrandContextSchema.safeParse({ typography: { faces } }).success,
        false,
        JSON.stringify(faces).slice(0, 200),
      );
    }
  });

  it("validates categorical, diverging, status, label-on-fill, and non-color chart roles", () => {
    const role = (fill: string, foreground = "#FFFFFF") => ({ fill, foreground });
    const chart = {
      baseline: "#112233",
      expected: "#445566",
      range: "#778899",
      categorical: [
        { ...role("#2463EB"), encoding: { marker: "circle", line: "solid" } },
        { ...role("#F69E23", "#1B1B1B"), encoding: { marker: "triangle", pattern: "diagonal" } },
      ],
      diverging: {
        negative: role("#1F4E9E"),
        neutral: role("#E4E2DD", "#1B3139"),
        positive: role("#B2402B"),
      },
      status: {
        success: role("#1E7F55"),
        warning: role("#F2B33D", "#1B1B1B"),
        error: role("#C4314B"),
        info: role("#2463EB"),
      },
    } as const;
    assert.deepEqual(brandUtils.parseBrandContext({ colors: { chart } }).colors.chart, chart);
    for (const override of [
      { categorical: [role("#2463EB")] },
      { categorical: [{ fill: "#2463EB" }, role("#F69E23")] },
      { categorical: [{ ...role("#2463EB"), encoding: { marker: "star" } }, role("#F69E23")] },
      { diverging: { negative: role("#1F4E9E"), positive: role("#B2402B") } },
      { status: { success: role("#1E7F55") } },
      { status: { ...chart.status, good: role("#1E7F55") } },
      { baseline: undefined },
    ]) {
      assert.equal(
        brandUtils.BrandContextSchema.safeParse({ colors: { chart: { ...chart, ...override } } })
          .success,
        false,
        JSON.stringify(override),
      );
    }
  });
});
