import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  colorContrastRatio,
  normalizeBrandPalette,
  unreadableAppearancePairs,
} from "../src/palette.ts";
import type { GeneratedBrandProfile } from "../src/schema.ts";

const profile: GeneratedBrandProfile = {
  name: "Databricks",
  shortName: "Databricks",
  tagline: "Data and AI.",
  description: "Data and AI platform.",
  colors: {
    primary: "#FF3621",
    primaryHover: "#E62B1E",
    accent: "#FF3621",
    foreground: "#1B3139",
    background: "#FFFFFF",
    surface: "#F7F7F7",
    muted: "#777777",
    border: "#DCE0E2",
  },
  typography: {
    sans: "Arial, sans-serif",
    mono: "monospace",
  },
  voice: {
    audience: ["data teams"],
    tone: ["direct"],
    principles: ["Be specific."],
    avoid: ["vague claims"],
  },
  links: {
    website: "https://www.databricks.com/",
  },
};

describe("generated brand palette", () => {
  it("preserves hue while making action and text colors WCAG AA readable", () => {
    const normalized = normalizeBrandPalette(profile);
    for (const color of [
      normalized.colors.primary,
      normalized.colors.primaryHover,
      normalized.colors.foreground,
      normalized.colors.muted,
    ]) {
      assert.ok(colorContrastRatio(color, normalized.colors.background) >= 5);
    }
    assert.notEqual(normalized.colors.primary, profile.colors.primary);
    assert.equal(normalized.colors.accent, profile.colors.accent);
  });

  const light = {
    page: { fill: "#FFFFFF", foreground: "#1B3139" },
    surface: { fill: "#F7F7F7", foreground: "#1B3139" },
    muted: { fill: "#EEF1F2", foreground: "#4E5C63" },
    border: "#DCE0E2",
    focus: "#0B5CAD",
    primary: { fill: "#B3261E", foreground: "#FFFFFF" },
  };
  const dark = {
    page: { fill: "#0F1A1F", foreground: "#F2F5F6" },
    surface: { fill: "#172429", foreground: "#F2F5F6" },
    muted: { fill: "#1F2F35", foreground: "#A9B6BC" },
    border: "#2E4148",
    focus: "#7FB2EE",
  };

  it("keeps readable appearance groups and drops unreadable ones whole", () => {
    assert.deepEqual(unreadableAppearancePairs(light), []);
    assert.deepEqual(unreadableAppearancePairs(dark), []);
    const kept = normalizeBrandPalette({
      ...profile,
      colors: { ...profile.colors, appearances: { light, dark } },
    });
    assert.deepEqual(kept.colors.appearances, { light, dark });

    const unreadableDark = { ...dark, muted: { fill: "#1F2F35", foreground: "#2A3A40" } };
    assert.deepEqual(unreadableAppearancePairs(unreadableDark), [
      "muted text contrast is below 4.5:1",
      "muted text on page contrast is below 4.5:1",
    ]);
    const partial = normalizeBrandPalette({
      ...profile,
      colors: { ...profile.colors, appearances: { light, dark: unreadableDark } },
    });
    assert.deepEqual(partial.colors.appearances, { light });

    const translucent = { ...light, focus: "#0B5CAD80" };
    assert.deepEqual(unreadableAppearancePairs(translucent), [
      "focus on page uses a translucent color",
      "focus on surface uses a translucent color",
    ]);
    const none = normalizeBrandPalette({
      ...profile,
      colors: { ...profile.colors, appearances: { light: translucent } },
    });
    assert.equal(none.colors.appearances, undefined);
  });
});
