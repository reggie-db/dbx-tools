/**
 * Accessibility normalization for model-generated interface palettes.
 *
 * @module
 */

import type { GeneratedBrandProfile } from "./schema.ts";

interface Rgb {
  red: number;
  green: number;
  blue: number;
}

/** Expand a schema-validated hex color into RGB channels. */
function hexToRgb(color: string): Rgb {
  const hex = color.slice(1);
  const expanded =
    hex.length === 3 ? [...hex].map((value) => `${value}${value}`).join("") : hex.slice(0, 6);
  return {
    red: Number.parseInt(expanded.slice(0, 2), 16),
    green: Number.parseInt(expanded.slice(2, 4), 16),
    blue: Number.parseInt(expanded.slice(4, 6), 16),
  };
}

/** Serialize RGB channels as a six-digit uppercase hex color. */
function rgbToHex(color: Rgb): string {
  const channel = (value: number) => Math.round(value).toString(16).padStart(2, "0").toUpperCase();
  return `#${channel(color.red)}${channel(color.green)}${channel(color.blue)}`;
}

/** WCAG relative luminance for one sRGB color. */
function relativeLuminance(color: Rgb): number {
  const channel = (value: number) => {
    const normalized = value / 255;
    return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(color.red) + 0.7152 * channel(color.green) + 0.0722 * channel(color.blue);
}

/** WCAG contrast ratio between two schema-valid hex colors. */
export function colorContrastRatio(foreground: string, background: string): number {
  const first = relativeLuminance(hexToRgb(foreground));
  const second = relativeLuminance(hexToRgb(background));
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Blend a color toward black or white past the AA threshold with rendering margin. */
function ensureContrast(color: string, background: string, minimum = 5): string {
  if (colorContrastRatio(color, background) >= minimum) return color;
  const source = hexToRgb(color);
  const backgroundIsLight = relativeLuminance(hexToRgb(background)) > 0.5;
  const target = backgroundIsLight ? 0 : 255;
  for (let amount = 0.05; amount <= 1; amount += 0.05) {
    const candidate = rgbToHex({
      red: source.red + (target - source.red) * amount,
      green: source.green + (target - source.green) * amount,
      blue: source.blue + (target - source.blue) * amount,
    });
    if (colorContrastRatio(candidate, background) >= minimum) return candidate;
  }
  return backgroundIsLight ? "#000000" : "#FFFFFF";
}

type AppearanceColors = NonNullable<
  NonNullable<GeneratedBrandProfile["colors"]["appearances"]>["light"]
>;

/** Minimum WCAG contrast for normal-size text. */
const TEXT_CONTRAST = 4.5;
/** Minimum WCAG contrast for focus indicators and control boundaries. */
const FOCUS_CONTRAST = 3;

/**
 * List the pairs in one appearance group that are not readable. Translucent
 * colors are reported rather than treated as opaque, because their rendered
 * value depends on a backdrop the group does not declare. Artwork is never
 * recolored to satisfy these checks.
 */
export function unreadableAppearancePairs(colors: AppearanceColors): string[] {
  const issues: string[] = [];
  const opaque = (value: string) => value.length === 4 || value.length === 7 || /ff$/i.test(value);
  const check = (name: string, foreground: string, fill: string, minimum: number) => {
    if (!opaque(foreground) || !opaque(fill)) {
      issues.push(`${name} uses a translucent color`);
    } else if (colorContrastRatio(foreground, fill) < minimum) {
      issues.push(`${name} contrast is below ${minimum}:1`);
    }
  };
  check("page text", colors.page.foreground, colors.page.fill, TEXT_CONTRAST);
  check("surface text", colors.surface.foreground, colors.surface.fill, TEXT_CONTRAST);
  check("muted text", colors.muted.foreground, colors.muted.fill, TEXT_CONTRAST);
  check("muted text on page", colors.muted.foreground, colors.page.fill, TEXT_CONTRAST);
  check("focus on page", colors.focus, colors.page.fill, FOCUS_CONTRAST);
  check("focus on surface", colors.focus, colors.surface.fill, FOCUS_CONTRAST);
  if (colors.primary) {
    check("primary label", colors.primary.foreground, colors.primary.fill, TEXT_CONTRAST);
    if (colors.primary.hover) {
      check(
        "primary hover label",
        colors.primary.hover.foreground,
        colors.primary.hover.fill,
        TEXT_CONTRAST,
      );
    }
  }
  if (colors.accent) {
    check("accent label", colors.accent.foreground, colors.accent.fill, TEXT_CONTRAST);
  }
  return issues;
}

/**
 * Make generated text and action colors readable against the page background,
 * and drop any proposed appearance group with an unreadable pair. Groups are
 * dropped whole rather than adjusted, so a dark appearance never silently
 * inherits light values.
 */
export function normalizeBrandPalette(profile: GeneratedBrandProfile): GeneratedBrandProfile {
  const background = profile.colors.background;
  const { appearances: proposed, ...colors } = profile.colors;
  const light =
    proposed?.light && unreadableAppearancePairs(proposed.light).length === 0
      ? proposed.light
      : undefined;
  const dark =
    proposed?.dark && unreadableAppearancePairs(proposed.dark).length === 0
      ? proposed.dark
      : undefined;
  return {
    ...profile,
    colors: {
      ...colors,
      primary: ensureContrast(profile.colors.primary, background),
      primaryHover: ensureContrast(profile.colors.primaryHover, background),
      foreground: ensureContrast(profile.colors.foreground, background),
      muted: ensureContrast(profile.colors.muted, background),
      ...(light || dark
        ? { appearances: { ...(light ? { light } : {}), ...(dark ? { dark } : {}) } }
        : {}),
    },
  };
}
