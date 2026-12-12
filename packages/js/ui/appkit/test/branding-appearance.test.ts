import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { brandFontLoads, defaultBrandContext, parseBrandContext } from "@dbx-tools/shared-core";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { applyBrandContext, brandCssVariables, loadBrandFonts } from "../src/branding/browser.ts";
import { BrandIcon, BrandLogo, BrandProvider } from "../src/branding/react/brand.tsx";

const bridge = await readFile(new URL("../src/branding/brand-bridge.css", import.meta.url), "utf8");

const light = {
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
} as const;
const dark = {
  page: { fill: "#0B1620", foreground: "#F2F5F8" },
  surface: { fill: "#132331", foreground: "#F2F5F8" },
  muted: { fill: "#1B2E3E", foreground: "#A9B8C6" },
  border: "#2A3F52",
  focus: "#7FB2EE",
  accent: { fill: "#1D3550", foreground: "#F2F5F8" },
} as const;

function fakeRoot() {
  const properties = new Map<string, string>();
  const attributes = new Map<string, string>();
  const root = {
    style: {
      setProperty: (name: string, value: string) => properties.set(name, value),
      removeProperty: (name: string) => properties.delete(name),
    },
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    removeAttribute: (name: string) => attributes.delete(name),
  } as unknown as HTMLElement;
  return { root, properties, attributes };
}

function rule(selector: string): string {
  const start = bridge.indexOf(`${selector} {`);
  assert.notEqual(start, -1, selector);
  return bridge.slice(start, bridge.indexOf("}", start));
}

describe("brand appearance bridge", () => {
  it("publishes paired appearance tokens and presence flags, then clears them for legacy input", () => {
    const { root, properties, attributes } = fakeRoot();
    const options = { root, updateTitle: false, updateFavicon: false } as const;
    applyBrandContext(parseBrandContext({ colors: { appearances: { light, dark } } }), options);
    assert.equal(properties.get("--brand-light-page"), "#FFFFFF");
    assert.equal(properties.get("--brand-light-primary-hover-foreground"), "#FFFFFF");
    assert.equal(properties.get("--brand-dark-muted-foreground"), "#A9B8C6");
    assert.equal(properties.get("--brand-dark-accent-foreground"), "#F2F5F8");
    assert.equal(properties.has("--brand-dark-primary"), false);
    assert.equal(attributes.has("data-brand-light"), true);
    assert.equal(attributes.has("data-brand-dark"), true);

    applyBrandContext(parseBrandContext({ colors: { appearances: { light } } }), options);
    assert.equal(attributes.has("data-brand-dark"), false);
    assert.equal(
      [...properties.keys()].some((name) => name.startsWith("--brand-dark-")),
      false,
    );

    applyBrandContext(defaultBrandContext, options);
    assert.equal(attributes.has("data-brand-light"), false);
    assert.equal(
      [...properties.keys()].some((name) => /^--brand-(?:light|dark)-/.test(name)),
      false,
    );
    assert.equal(brandCssVariables(defaultBrandContext)["--brand-light-page"], undefined);
  });

  it("maps complete groups onto native tokens with AppKit precedence", () => {
    const explicitLight = rule(":root.light[data-brand][data-brand-light]");
    for (const pattern of [
      /--background: var\(--brand-light-page\);/,
      /--foreground: var\(--brand-light-page-foreground\);/,
      /--card: var\(--brand-light-surface\);/,
      /--popover-foreground: var\(--brand-light-surface-foreground\);/,
      /--muted-foreground: var\(--brand-light-muted-foreground\);/,
      /--input: var\(--brand-light-border\);/,
      /--ring: var\(--brand-light-focus\);/,
      /--primary: var\(--brand-light-primary, var\(--brand-color-primary\)\);/,
      /--primary-foreground: var\(\s*--brand-light-primary-foreground,\s*var\(--brand-color-background\)\s*\);/,
      /--accent-foreground: var\(--brand-light-accent-foreground, var\(--foreground\)\);/,
      /--chart-grid: var\(--brand-light-border\);/,
    ]) {
      assert.match(explicitLight, pattern);
    }
    const explicitDark = rule(":root.dark[data-brand][data-brand-dark]");
    assert.match(explicitDark, /--background: var\(--brand-dark-page\);/);
    assert.doesNotMatch(explicitDark, /--brand-light-/);
    assert.match(
      bridge,
      /@media \(prefers-color-scheme: light\) \{\s*:root\[data-brand\]\[data-brand-light\]:not\(\.dark\) \{/,
    );
    assert.match(
      bridge,
      /@media \(prefers-color-scheme: dark\) \{\s*:root\[data-brand\]\[data-brand-dark\]:not\(\.light\) \{/,
    );
    // Legacy contexts without groups never remap neutrals.
    assert.doesNotMatch(rule(":root[data-brand]"), /--background:/);
  });
});

describe("brand artwork placement", () => {
  it("backs artwork on primary only when recorded and reports a dark fallback", () => {
    const context = parseBrandContext({
      assets: {
        icon: {
          light: "https://acme.example/icon.svg",
          onPrimary: "backed",
          availability: { light: { status: "verified" }, dark: { status: "absent" } },
        },
        logo: {
          light: "https://acme.example/logo.svg",
          dark: "https://acme.example/logo-dark.svg",
          onPrimary: "direct",
        },
        favicon: "https://acme.example/favicon.ico",
      },
    });
    const icon = renderToStaticMarkup(
      createElement(BrandProvider, { context }, createElement(BrandIcon, { placement: "primary" })),
    );
    assert.match(icon, /data-brand-on-primary="backed"/);
    assert.match(icon, /data-brand-dark-fallback=""/);
    assert.match(icon, /background-color:var\(--brand-color-background\)/);
    assert.match(icon, /srcSet="https:\/\/acme.example\/icon.svg"/);

    const logo = renderToStaticMarkup(
      createElement(BrandProvider, { context }, createElement(BrandLogo, { placement: "primary" })),
    );
    assert.doesNotMatch(logo, /background-color/);
    assert.doesNotMatch(logo, /data-brand-dark-fallback/);
    assert.match(logo, /srcSet="https:\/\/acme.example\/logo-dark.svg"/);
  });
});

class FakeFontFace {
  static loads: Array<{ resolve(): void; reject(error: Error): void }> = [];
  constructor(
    readonly family: string,
    readonly source: string | ArrayBuffer,
    readonly descriptors: FontFaceDescriptors,
  ) {}
  load(): Promise<this> {
    return new Promise((resolve, reject) => {
      FakeFontFace.loads.push({ resolve: () => resolve(this), reject });
    });
  }
}

function fakeFonts() {
  const faces = new Set<FakeFontFace>();
  return {
    faces,
    fonts: {
      add: (face: FakeFontFace) => faces.add(face),
      delete: (face: FakeFontFace) => faces.delete(face),
    } as unknown as FontFaceSet,
  };
}

describe("brand font loading", () => {
  const bytes = Buffer.from("verified font bytes");
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const faces = [
    {
      family: "Brand Sans",
      url: `data:font/woff2;base64,${bytes.toString("base64")}`,
      format: "woff2",
      weight: 400,
      style: "normal",
      sha256,
      source: "https://acme.example/fonts/regular.woff2",
      embedding: { permission: "permitted" },
    },
    {
      family: "Brand Sans",
      url: "https://acme.example/fonts/bold-italic.woff2",
      format: "woff2",
      weight: 700,
      style: "italic",
      sha256,
      embedding: { permission: "unknown" },
    },
  ] as const;

  it("verifies integrity, applies descriptors, and releases owned faces", async () => {
    FakeFontFace.loads = [];
    const { faces: registered, fonts } = fakeFonts();
    const requests: string[] = [];
    const pending = loadBrandFonts(
      brandFontLoads(parseBrandContext({ typography: { faces } }).typography),
      {
        fonts,
        FontFace: FakeFontFace as unknown as typeof FontFace,
        fetch: (async (url: string) => {
          requests.push(url);
          return new Response(bytes);
        }) as typeof fetch,
      },
    );
    while (FakeFontFace.loads.length < 2) await new Promise((resolve) => setImmediate(resolve));
    for (const load of FakeFontFace.loads) load.resolve();
    const loaded = await pending;
    assert.deepEqual(
      loaded.results.map((result) => result.status),
      ["loaded", "loaded"],
    );
    assert.deepEqual(requests, ["https://acme.example/fonts/bold-italic.woff2"]);
    const descriptors = [...registered].map((face) => face.descriptors);
    assert.deepEqual(descriptors, [
      { weight: "400", style: "normal" },
      { weight: "700", style: "italic" },
    ]);
    assert.ok([...registered].every((face) => face.source instanceof ArrayBuffer));
    loaded.release();
    assert.equal(registered.size, 0);
  });

  it("falls back on integrity mismatch, decode failure, and release before load", async () => {
    FakeFontFace.loads = [];
    const { faces: registered, fonts } = fakeFonts();
    const options = {
      fonts,
      FontFace: FakeFontFace as unknown as typeof FontFace,
      fetch: (async () => new Response("tampered")) as unknown as typeof fetch,
    };
    const typography = parseBrandContext({ typography: { faces } }).typography;
    const pending = loadBrandFonts(brandFontLoads(typography), options);
    while (FakeFontFace.loads.length < 1) await new Promise((resolve) => setImmediate(resolve));
    FakeFontFace.loads[0]!.reject(new Error("decode failed"));
    const result = await pending;
    assert.deepEqual(
      result.results.map(({ status, error }) => [status, error?.message]),
      [
        ["failed", "decode failed"],
        ["failed", "Font bytes do not match the declared SHA-256 digest"],
      ],
    );
    assert.equal(registered.size, 0);

    FakeFontFace.loads = [];
    const legacy = brandFontLoads(
      parseBrandContext({
        typography: {
          webFont: { family: "Legacy", url: "https://acme.example/legacy.woff2", format: "woff2" },
        },
      }).typography,
    );
    const controller = new AbortController();
    const stale = loadBrandFonts(legacy, { ...options, signal: controller.signal });
    while (FakeFontFace.loads.length < 1) await new Promise((resolve) => setImmediate(resolve));
    controller.abort();
    FakeFontFace.loads[0]!.resolve();
    assert.equal((await stale).results[0]!.status, "failed");
    assert.equal(registered.size, 0);
  });
});
