import type { BrandContext } from "@dbx-tools/shared-core";

export interface BrandPaletteColor {
  /** Dotted path below `brand.colors`, such as `appearances.dark.primary.fill`. */
  name: string;
  value: string;
}

function paletteColors(value: unknown, path: string[]): BrandPaletteColor[] {
  if (typeof value === "string") {
    // Chart roles also carry line, marker, and pattern names.
    return value.startsWith("#") ? [{ name: path.join("."), value }] : [];
  }
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, child]: [string, unknown]) =>
    paletteColors(child, [...path, Array.isArray(value) ? String(Number(key) + 1) : key]),
  );
}

/** List every color in a brand palette, including nested chart and appearance roles. */
export function brandPalette(colors: BrandContext["colors"]): BrandPaletteColor[] {
  return paletteColors(colors, []);
}
