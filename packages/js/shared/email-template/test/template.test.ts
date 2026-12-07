import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultBrandContext, parseBrandContext } from "@dbx-tools/shared-core";
import { dbxToolsEmailAssetDataUrls } from "../src/generated/assets.ts";
import {
  defaultEmailBrand,
  EmailBrandSchema,
  emailBrandFromContext,
  normalizeEmailMarkdown,
  resolveEmailBrand,
} from "../src/template.tsx";

describe("email template brand", () => {
  it("validates the serialized brand without inserting render-time defaults", () => {
    assert.deepEqual(
      EmailBrandSchema.parse({ accent: "#123456", fontFamily: "Arial", extra: "ignored" }),
      { accent: "#123456", fontFamily: "Arial" },
    );
    assert.deepEqual(EmailBrandSchema.parse(defaultEmailBrand), defaultEmailBrand);
    assert.equal(EmailBrandSchema.safeParse({ accent: "#123456" }).success, false);
    assert.equal(
      EmailBrandSchema.safeParse({ accent: "#123456", fontFamily: "Arial", monoFontFamily: 7 })
        .success,
      false,
    );
  });

  it("projects the repository brand into email-safe defaults", () => {
    assert.equal(defaultEmailBrand.accent, defaultBrandContext.colors.primary);
    assert.equal(defaultEmailBrand.background, defaultBrandContext.colors.surface);
    assert.equal(defaultEmailBrand.name, defaultBrandContext.name);
    assert.equal(defaultEmailBrand.monoFontFamily, defaultBrandContext.typography.mono);
  });

  it("merges a consumer override over the repository defaults", () => {
    const resolved = resolveEmailBrand({
      accent: "#123456",
      fontFamily: "Arial, sans-serif",
      monoFontFamily: "Courier New, monospace",
      name: "Acme",
    });
    assert.equal(resolved.accent, "#123456");
    assert.equal(resolved.name, "Acme");
    assert.equal(resolved.monoFontFamily, "Courier New, monospace");
    assert.equal(resolved.border, defaultBrandContext.colors.border);
  });

  it("keeps fetchable brand assets and drops package references", () => {
    const remote = parseBrandContext({
      assets: { logo: { light: "https://example.com/logo.svg" } },
    });
    assert.equal(emailBrandFromContext(remote).logoUrl, "https://example.com/logo.svg");
    assert.equal(emailBrandFromContext(defaultBrandContext).logoUrl, undefined);
    assert.equal(defaultEmailBrand.logoUrl, dbxToolsEmailAssetDataUrls.logo);
  });

  it("uses dark-surface artwork on the accent header without wrapping the logo", () => {
    const brand = emailBrandFromContext(
      parseBrandContext({
        colors: { primary: "#BF2919" },
        assets: {
          logo: { light: "https://example.com/red.svg", dark: "https://example.com/white.svg" },
        },
      }),
    );
    assert.equal(brand.logoUrl, "https://example.com/white.svg");
    assert.equal(brand.headerBackground, brand.accent);
    assert.equal(brand.onAccent, "#ffffff");
    assert.equal(resolveEmailBrand(brand).headerBackground, brand.headerBackground);
    assert.equal(resolveEmailBrand().headerBackground, defaultEmailBrand.accent);
    assert.equal(
      resolveEmailBrand({ accent: "#BF2919", fontFamily: "Arial", logoUrl: brand.logoUrl })
        .headerBackground,
      "#BF2919",
    );
  });

  it("uses a neutral header when only light-surface artwork exists", () => {
    const context = parseBrandContext({
      colors: { primary: "#BF2919" },
      assets: { logo: { light: "https://example.com/red.svg" } },
    });
    const brand = emailBrandFromContext(context);
    assert.equal(brand.logoUrl, context.assets.logo.light);
    assert.equal(brand.headerBackground, context.colors.background);
    assert.equal(brand.onAccent, context.colors.foreground);
    assert.notEqual(brand.headerBackground, brand.accent);
  });

  it("selects the header surface from the supplied artwork variants", () => {
    const context = parseBrandContext();
    const brand = emailBrandFromContext(context, { light: "https://example.com/icon.png" });
    assert.equal(brand.logoUrl, "https://example.com/icon.png");
    assert.equal(brand.headerBackground, context.colors.background);
    assert.equal(brand.onAccent, context.colors.foreground);
  });

  it("reuses the portable web-font contract without inserting a font asset default", () => {
    const brand = emailBrandFromContext(
      parseBrandContext({
        typography: {
          sans: '"Brand Sans", Arial, sans-serif',
          webFont: {
            family: "Brand Sans",
            url: "https://assets.example.com/brand.woff2",
            format: "woff2",
          },
        },
      }),
    );
    assert.deepEqual(EmailBrandSchema.parse(brand).webFont, brand.webFont);
    assert.deepEqual(resolveEmailBrand(brand).webFont, brand.webFont);
    assert.equal(resolveEmailBrand().webFont, undefined);
    assert.equal(
      EmailBrandSchema.safeParse({ ...brand, webFont: { ...brand.webFont, format: "css" } })
        .success,
      false,
    );
  });

  it("embeds a transparent PNG for the dark email header", () => {
    const encoded = dbxToolsEmailAssetDataUrls.logo.split(",", 2)[1];
    assert.ok(encoded);
    const png = Buffer.from(encoded, "base64");
    assert.equal(png.subarray(1, 4).toString("ascii"), "PNG");
    assert.equal(png[25], 6, "PNG color type must be RGBA");
    assert.equal(png.readUInt32BE(16), png.readUInt32BE(20), "header uses a square brand mark");
  });
});

describe("email content normalization", () => {
  it("removes shared indentation without rewriting content", () => {
    assert.equal(normalizeEmailMarkdown("\n    # Hello\n\n    World\n"), "# Hello\n\nWorld");
  });
});
