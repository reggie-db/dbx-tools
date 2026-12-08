import { describe, expect, it } from "bun:test";
import {
  parsePresentationBrand,
  presentationContrastRatio,
  resolvePresentationBrand,
  resolvePresentationColors,
} from "../src/branding.ts";

describe("presentation brand extension", () => {
  it("uses the portable display stack separately from body typography", () => {
    const resolved = resolvePresentationBrand(
      parsePresentationBrand({
        typography: {
          display: "Display Face, serif",
          sans: "Body Face, sans-serif",
          mono: "Code Face, monospace",
        },
      }),
      {
        fonts: [
          { family: "Display Face", exportEligible: true },
          { family: "Body Face", exportEligible: true },
          { family: "Code Face", exportEligible: true },
        ],
      },
    );
    expect(resolved.fonts.display.requested).toBe("Display Face");
    expect(resolved.fonts.body.requested).toBe("Body Face");
  });

  it("accepts old brands without a presentation namespace", () => {
    const brand = parsePresentationBrand({ name: "Sample" });
    expect(brand.extension.version).toBe(1);
    expect(resolvePresentationColors(brand).canvas.surface).toBe(brand.context.colors.background);
  });

  it("retains unrelated namespaces and resolves accent panels from source tokens", () => {
    const brand = parsePresentationBrand({
      name: "Sample",
      colors: { accent: "#FF0000" },
      extensions: {
        unrelated: { owner: "another" },
        presentation: {
          version: 1,
          canvas: { surface: "background", foreground: "foreground", rule: "border" },
          accentPanel: { surface: "accent", foreground: "background", rule: "accent" },
        },
      },
    });
    expect(brand.context.extensions.unrelated).toEqual({ owner: "another" });
    expect(resolvePresentationColors(brand).accentPanel?.surface).toBe("#FF0000");
  });

  it("rejects unsupported versions and undefined token names at their paths", () => {
    const invalidVersion = {
      version: 2,
      canvas: { surface: "background", foreground: "foreground", rule: "border" },
    };
    const invalidToken = {
      version: 1,
      canvas: { surface: "imaginary", foreground: "foreground", rule: "border" },
    };
    expect(() => parsePresentationBrand({ extensions: { presentation: invalidVersion } })).toThrow(
      /version/,
    );
    expect(() => parsePresentationBrand({ extensions: { presentation: invalidToken } })).toThrow(
      /canvas.*surface/s,
    );
    expect(() => parsePresentationBrand({ extensions: { presentation: null } })).toThrow();
  });

  it("consumes the generated brand package's portable brand without changing other namespaces", () => {
    const generated = {
      brand: {
        name: "Acme",
        typography: {
          webFont: { family: "Acme Sans", format: "woff2", url: "https://acme.example/font.woff2" },
        },
        extensions: { generator: { version: 1 } },
      },
    };
    const parsed = parsePresentationBrand(generated.brand);
    expect(parsed.context.typography.webFont?.family).toBe("Acme Sans");
    expect(parsed.context.extensions.generator).toEqual({ version: 1 });
    expect(parsed.extension.canvas).toEqual({
      surface: "background",
      foreground: "foreground",
      rule: "border",
    });
  });

  it("resolves brand swaps from authored bindings without accumulating changes", () => {
    const first = parsePresentationBrand({
      name: "First",
      colors: { accent: "#111111", background: "#FFFFFF" },
      typography: { sans: "First Sans, sans-serif", mono: "First Mono, monospace" },
      extensions: {
        presentation: {
          version: 1,
          canvas: { surface: "background", foreground: "foreground", rule: "border" },
          accentPanel: { surface: "accent", foreground: "background", rule: "accent" },
        },
      },
    });
    const second = parsePresentationBrand({
      name: "Second",
      colors: { accent: "#0044AA", background: "#FFFFFF" },
      typography: { sans: "Second Sans, sans-serif", mono: "Second Mono, monospace" },
    });
    const firstResources = {
      fonts: [
        { family: "First Sans", exportEligible: true },
        { family: "First Mono", exportEligible: true },
      ],
    };
    const secondResources = {
      fonts: [
        { family: "Second Sans", exportEligible: true },
        { family: "Second Mono", exportEligible: true },
      ],
    };
    const firstResolution = resolvePresentationBrand(first, firstResources);
    expect(resolvePresentationBrand(first, firstResources)).toEqual(firstResolution);
    expect(resolvePresentationBrand(second, secondResources).name).toBe("Second");
    expect(resolvePresentationBrand(first, firstResources)).toEqual(firstResolution);
    expect(
      presentationContrastRatio(
        firstResolution.colors.accentPanel!.surface,
        firstResolution.colors.accentPanel!.foreground,
      ),
    ).toBeGreaterThanOrEqual(4.5);
    expect(firstResolution.findings.some((finding) => finding.code === "foreground_contrast")).toBe(
      false,
    );
  });

  it("reports missing fonts, records explicit substitution, and preserves authentic logo metadata", () => {
    const brand = parsePresentationBrand({
      name: "Airline",
      assets: {
        logo: { light: "assets/logo-light.svg", dark: "assets/logo-dark.svg" },
      },
      typography: { sans: "AmericanSans, sans-serif", mono: "Mono, monospace" },
      extensions: {
        presentation: {
          version: 1,
          canvas: { surface: "background", foreground: "foreground", rule: "border" },
          logoVariant: "dark",
          fonts: {
            display: "AmericanSans",
            body: "AmericanSans",
            code: "Mono",
            substitutions: { AmericanSans: "Authorized Sans" },
          },
        },
      },
    });
    const missing = resolvePresentationBrand(brand, {
      fonts: [{ family: "Mono", exportEligible: true }],
    });
    expect(missing.findings.filter((finding) => finding.code === "font_unavailable")).toHaveLength(
      2,
    );

    const resolved = resolvePresentationBrand(brand, {
      fonts: [
        { family: "Authorized Sans", exportEligible: true },
        { family: "Mono", exportEligible: true },
      ],
      logos: {
        "assets/logo-dark.svg": {
          reference: "assets/logo-dark.svg",
          sha256: "a".repeat(64),
          width: 240,
          height: 60,
        },
      },
    });
    expect(resolved.fonts.display).toMatchObject({
      requested: "AmericanSans",
      resolved: "Authorized Sans",
      substituted: true,
    });
    expect(resolved.logo).toEqual({
      variant: "dark",
      reference: "assets/logo-dark.svg",
      sha256: "a".repeat(64),
      width: 240,
      height: 60,
    });
    expect(resolved.logo!.width! / resolved.logo!.height!).toBe(4);
  });

  it("reports insufficient pairings and rejects attempts to style host controls", () => {
    const lowContrast = resolvePresentationBrand(
      parsePresentationBrand({
        colors: { background: "#FFFFFF", foreground: "#FFFFFF" },
      }),
    );
    expect(lowContrast.findings.some((finding) => finding.code === "foreground_contrast")).toBe(
      true,
    );
    expect(() =>
      parsePresentationBrand({
        extensions: {
          presentation: {
            version: 1,
            canvas: { surface: "background", foreground: "foreground", rule: "border" },
            hostControls: { surface: "accent" },
          },
        },
      }),
    ).toThrow();
  });
});
