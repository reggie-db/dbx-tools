/**
 * Browser-safe brand contract, defaults, and LLM serialization helpers.
 *
 * Asset values are intentionally strings: they may be relative file paths,
 * package exports, data URLs, or network URLs depending on the consumer.
 *
 * @module
 */
import { z } from "zod";

const nonBlankString = z.string().trim().min(1);
const color = z.string().regex(/^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i, "Expected a hex color.");
const pixels = z.number().int().positive().max(256);
const fontWeight = z.number().int().min(100).max(900);
const embeddedFontDataUrl = nonBlankString
  .max(3 * 1024 * 1024)
  .regex(
    /^data:font\/(?:woff2|woff|ttf|otf);base64,[A-Za-z\d+/]+={0,2}$/,
    "Expected a base64-encoded font data URL.",
  );

/** Portable font formats supported by browser brand loading. */
export const BrandFontFormatSchema = z.enum(["woff2", "woff", "truetype", "opentype"]);

const BrandFontDescriptorSchema = z
  .object({
    family: nonBlankString
      .regex(/^[\p{L}\p{N} ._-]+$/u)
      .describe("Font family provided by the asset and named in the sans-serif stack."),
    format: BrandFontFormatSchema.describe("Format of the referenced primary font file."),
  })
  .strict();

/** Verified public font reference accepted from model-backed brand research. */
export const BrandRemoteWebFontSchema = BrandFontDescriptorSchema.extend({
  url: z
    .url({ protocol: /^https$/ })
    .refine(
      (value) => !/[\s'"()<>\\]/.test(value),
      "Expected an HTTPS font-file URL safe for a CSS url().",
    )
    .describe("Public HTTPS URL of a font file verified from the brand's sources."),
})
  .strict()
  .describe("Verified public web-font asset eligible for bounded download.");

/** Self-contained font asset embedded directly in a portable brand package. */
export const BrandEmbeddedWebFontSchema = BrandFontDescriptorSchema.extend({
  url: embeddedFontDataUrl.describe("Base64 font asset embedded in the brand JSON."),
})
  .strict()
  .superRefine((font, context) => {
    const mime = font.url.slice("data:font/".length, font.url.indexOf(";base64,"));
    const expected =
      font.format === "truetype" ? "ttf" : font.format === "opentype" ? "otf" : font.format;
    if (mime !== expected) {
      context.addIssue({
        code: "custom",
        path: ["url"],
        message: `Expected a font/${expected} data URL for format ${font.format}.`,
      });
    }
  })
  .describe("Self-contained web-font asset embedded in the portable brand package.");

/** Remote or embedded primary web-font asset. */
export const BrandWebFontSchema = z
  .union([BrandRemoteWebFontSchema, BrandEmbeddedWebFontSchema])
  .describe("Optional remote or embedded primary web-font asset.");

const BrandTextStyleSchema = z
  .object({
    size: pixels.optional().describe("Optional font size in CSS pixels."),
    lineHeight: pixels.optional().describe("Optional line height in CSS pixels."),
    weight: fontWeight.optional().describe("Optional numeric CSS font weight."),
  })
  .strict()
  .describe("Semantic text size, line height, and weight.");

/** Optional semantic colors for charts with baseline, expected, and range series. */
export const BrandChartColorsSchema = z
  .object({
    baseline: color.describe("Observed or baseline series color."),
    expected: color.describe("Expected, target, or comparison series color."),
    range: color.describe("Range, interval, or uncertainty series color."),
  })
  .strict()
  .describe("Optional semantic chart palette.");

/** Semantic typography scale shared by application and assistant surfaces. */
export const BrandTypographySchema = z
  .object({
    sans: nonBlankString
      .default("'DM Sans', ui-sans-serif, system-ui, sans-serif")
      .describe("Primary sans-serif CSS font stack."),
    mono: nonBlankString
      .default("'DM Mono', ui-monospace, SFMono-Regular, Menlo, monospace")
      .describe("Monospace CSS font stack for code and tabular technical content."),
    display: nonBlankString
      .optional()
      .describe("Optional heading and presentation-display font stack; sans is the fallback."),
    webFont: BrandWebFontSchema.optional().describe(
      "Optional remote or embedded primary font; unsupported clients keep the stack.",
    ),
    body: BrandTextStyleSchema.optional().describe("Default prose and control-label typography."),
    title: BrandTextStyleSchema.optional().describe(
      "Compact section and embedded-surface title typography.",
    ),
    caption: BrandTextStyleSchema.optional().describe(
      "Supporting labels, metadata, and compact tool-summary typography.",
    ),
  })
  .strict()
  .prefault({})
  .describe("Portable font families and semantic text scale.");

/** Semantic density values shared by application and assistant surfaces. */
export const BrandDensitySchema = z
  .object({
    controlHeight: pixels
      .optional()
      .describe("Optional default interactive control height in CSS pixels."),
    sectionSpacing: pixels
      .optional()
      .describe("Optional spacing between adjacent content sections in CSS pixels."),
  })
  .strict()
  .describe("Portable control and section density.");

/** Package asset references used when a brand context supplies no custom artwork. */
export const DEFAULT_BRAND_ASSETS = {
  icon: {
    light: "@dbx-tools/ui/branding/assets/icon-light.svg",
    dark: "@dbx-tools/ui/branding/assets/icon-dark.svg",
  },
  logo: {
    light: "@dbx-tools/ui/branding/assets/logo-light.svg",
    dark: "@dbx-tools/ui/branding/assets/logo-dark.svg",
  },
  favicon: "@dbx-tools/ui/branding/assets/icon-light.svg",
} as const;

/** Validates light and optional dark variants for one visual asset. */
export const BrandAssetSetSchema = z
  .object({
    light: nonBlankString.describe("Asset for light surfaces."),
    dark: nonBlankString.optional().describe("Asset for dark surfaces; light is the fallback."),
    onPrimary: z
      .enum(["direct", "backed"])
      .optional()
      .describe(
        "Whether the asset can render directly on the primary color or needs the brand background behind it.",
      ),
  })
  .strict()
  .describe("Theme-aware references to one visual asset.");

/** Strict brand palette whose omitted colors resolve to the dbx tools defaults. */
export const BrandColorsSchema = z
  .object({
    primary: color.default("#1B3139").describe("Primary action and identity color."),
    primaryHover: color.default("#0E538B").describe("Primary hover or pressed color."),
    accent: color.default("#00A972").describe("Secondary accent color."),
    foreground: color.default("#1B3139").describe("Default text and mark color."),
    background: color.default("#FFFFFF").describe("Default page background."),
    surface: color.default("#F9F7F4").describe("Secondary surface background."),
    muted: color.default("#618794").describe("Muted text color."),
    border: color.default("#E4E2DD").describe("Default border color."),
    chart: BrandChartColorsSchema.optional().describe(
      "Optional semantic colors used before the categorical chart cycle.",
    ),
  })
  .strict()
  .prefault({});

/** Strict audience, tone, principle, and avoidance lists with practical defaults. */
export const BrandVoiceSchema = z
  .object({
    audience: z
      .array(nonBlankString)
      .default(["Databricks developers", "application engineers", "AI agents"]),
    tone: z.array(nonBlankString).default(["direct", "practical", "technical", "approachable"]),
    principles: z
      .array(nonBlankString)
      .default([
        "Lead with the useful outcome.",
        "Prefer concrete examples and accurate technical language.",
        "Keep product claims specific and defensible.",
      ]),
    avoid: z
      .array(nonBlankString)
      .default(["unsupported superlatives", "vague AI claims", "unnecessary jargon"]),
    lexicon: z
      .array(nonBlankString.max(120))
      .max(200)
      .optional()
      .describe("Brand and product terms whose spelling and language must be preserved."),
  })
  .strict()
  .prefault({});

/**
 * Strict portable brand contract that fills identity, assets, colors,
 * typography, voice, links, and extension defaults during parsing.
 */
export const BrandContextSchema = z
  .object({
    schemaVersion: z.literal("1").default("1"),
    name: nonBlankString.default("dbx tools").describe("Canonical display name."),
    shortName: nonBlankString.default("dbx").describe("Compact name for constrained UI."),
    tagline: nonBlankString
      .optional()
      .describe("Optional product line suitable for a header or metadata."),
    description: nonBlankString
      .default(
        "Companion packages for Databricks developers building apps, agents, data workflows, and reusable UI.",
      )
      .describe("Plain-language product description."),
    assets: z
      .object({
        icon: BrandAssetSetSchema.default(DEFAULT_BRAND_ASSETS.icon),
        logo: BrandAssetSetSchema.default(DEFAULT_BRAND_ASSETS.logo),
        favicon: nonBlankString.default(DEFAULT_BRAND_ASSETS.favicon),
      })
      .strict()
      .default(DEFAULT_BRAND_ASSETS),
    colors: BrandColorsSchema,
    typography: BrandTypographySchema,
    density: BrandDensitySchema.optional().describe(
      "Optional semantic control height and section spacing.",
    ),
    voice: BrandVoiceSchema,
    links: z
      .object({
        website: z.string().url().default("https://dbx.tools"),
        repository: z.string().url().optional(),
        documentation: z.string().url().default("https://docs.dbx.tools/"),
      })
      .strict()
      .prefault({}),
    extensions: z
      .record(nonBlankString, z.unknown())
      .default({})
      .describe("Namespaced consumer-specific values that do not belong in the portable core."),
  })
  .strict()
  .describe("Portable identity, visual, and voice context for UI, libraries, and LLMs.");

/** Fully validated brand context after every schema default has been applied. */
export type BrandContext = z.output<typeof BrandContextSchema>;
/** Input accepted by {@link BrandContextSchema}, before defaults are materialized. */
export type BrandContextInput = z.input<typeof BrandContextSchema>;
/** Theme-aware light and optional dark references for one brand asset. */
export type BrandAssetSet = z.output<typeof BrandAssetSetSchema>;

/** Validate input and fill every dbx tools default. */
export function parseBrandContext(input: unknown = {}): BrandContext {
  return BrandContextSchema.parse(input);
}

/** Canonical dbx tools brand context with all schema defaults resolved. */
export const defaultBrandContext: BrandContext = parseBrandContext({
  tagline: "Practical tools for Databricks builders.",
});
