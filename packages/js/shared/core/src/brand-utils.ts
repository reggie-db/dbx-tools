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

/** Maximum number of font faces one portable brand package may declare. */
export const MAX_BRAND_FONT_FACES = 12;

/** CSS font style of one declared face. */
export const BrandFontStyleSchema = z
  .enum(["normal", "italic", "oblique"])
  .describe("CSS font-style descriptor verified from the face's source and font metadata.");

/** Inclusive variable-font weight axis range. */
export const BrandFontWeightRangeSchema = z
  .object({
    min: fontWeight.describe("Smallest weight supported by the variable font."),
    max: fontWeight.describe("Largest weight supported by the variable font."),
  })
  .strict()
  .refine((range) => range.min <= range.max, "Expected min to be at most max.")
  .describe("Verified variable-font weight range.");

/** Redistribution decision recorded for one font face. */
export const BrandFontEmbeddingSchema = z
  .object({
    permission: z
      .enum(["permitted", "prohibited", "unknown"])
      .describe(
        "Whether positive evidence permits embedding the face in a portable package. Fetchability alone is not permission.",
      ),
    evidence: nonBlankString
      .max(500)
      .optional()
      .describe("License URL or statement that supports the permission decision."),
  })
  .strict()
  .describe("Embedding-policy evidence for one font face. This is evidence, not legal advice.");

const fontFaceFields = {
  weight: z
    .union([fontWeight, BrandFontWeightRangeSchema])
    .describe("Static numeric CSS weight, or the verified variable weight range."),
  style: BrandFontStyleSchema,
  sha256: z
    .string()
    .regex(/^[\da-f]{64}$/, "Expected a lowercase hex SHA-256 digest.")
    .describe("SHA-256 digest of the font bytes, computed from the fetched file."),
  embedding: BrandFontEmbeddingSchema,
};

const httpsSourceUrl = z
  .url({ protocol: /^https$/ })
  .describe("Original HTTPS location declared by the brand's stylesheet or source.");

/** Remote font face whose bytes were fetched and hashed but not embedded. */
export const BrandRemoteFontFaceSchema = BrandRemoteWebFontSchema.extend({
  ...fontFaceFields,
  source: httpsSourceUrl.optional(),
})
  .strict()
  .describe("Verified remote font face loaded from its public HTTPS location.");

/** Font face embedded in the package after explicit opt-in and positive permission evidence. */
export const BrandEmbeddedFontFaceSchema = BrandEmbeddedWebFontSchema.safeExtend({
  ...fontFaceFields,
  source: httpsSourceUrl,
})
  .strict()
  .superRefine((face, context) => {
    if (face.embedding.permission !== "permitted") {
      context.addIssue({
        code: "custom",
        path: ["embedding", "permission"],
        message: "Embedded font faces require permitted embedding evidence.",
      });
    }
  })
  .describe("Verified font face embedded in the portable brand package.");

/** Remote or embedded verified font face. */
export const BrandFontFaceSchema = z
  .union([BrandRemoteFontFaceSchema, BrandEmbeddedFontFaceSchema])
  .describe("Verified font face with family, weight, style, integrity, and embedding evidence.");

const fontFaceKey = (face: z.output<typeof BrandFontFaceSchema>): string => {
  const weight =
    typeof face.weight === "number" ? face.weight : `${face.weight.min}-${face.weight.max}`;
  return `${face.family.toLowerCase()}|${weight}|${face.style}`;
};

/** One filled color and the foreground that remains readable on it. */
export const BrandColorRoleSchema = z
  .object({
    fill: color.describe("Filled background color."),
    foreground: color.describe("Text and icon color readable on the fill."),
  })
  .strict()
  .describe("Filled color paired with its readable foreground.");

/** Complete neutral, filled, and focus colors for one light or dark appearance. */
export const BrandAppearanceColorsSchema = z
  .object({
    page: BrandColorRoleSchema.describe("Page background and its default text."),
    surface: BrandColorRoleSchema.describe("Card, popover, and other secondary-surface colors."),
    muted: BrandColorRoleSchema.describe(
      "Muted surface fill and the secondary text color, readable on the page and muted fill.",
    ),
    border: color.describe("Separator, border, and input outline color."),
    focus: color.describe("Keyboard focus color distinguishable from the page and surfaces."),
    primary: BrandColorRoleSchema.extend({
      hover: BrandColorRoleSchema.optional().describe("Hover or pressed primary fill and text."),
    })
      .strict()
      .optional()
      .describe("Filled primary action color and its readable label color."),
    accent: BrandColorRoleSchema.optional().describe(
      "Selection and hover fill with its readable foreground.",
    ),
  })
  .strict()
  .describe("Complete color pairs for one appearance.");

/** Optional complete light and dark appearance groups. */
export const BrandAppearancesSchema = z
  .object({
    light: BrandAppearanceColorsSchema.optional().describe("Colors for the light appearance."),
    dark: BrandAppearanceColorsSchema.optional().describe(
      "Colors for the dark appearance. When omitted, dark mode keeps native neutrals.",
    ),
  })
  .strict()
  .refine((value) => value.light !== undefined || value.dark !== undefined, {
    message: "Expected a light or dark appearance.",
  })
  .describe("Paired appearance colors. Light values are never used as dark fallbacks.");

/** Identity-independent, non-color encoding hints for one chart role. */
export const BrandChartEncodingSchema = z
  .object({
    line: z.enum(["solid", "dashed", "dotted"]).optional().describe("Line or outline dash style."),
    marker: z
      .enum(["circle", "square", "triangle", "diamond"])
      .optional()
      .describe("Point marker shape."),
    pattern: z
      .enum(["none", "diagonal", "dots", "crosshatch"])
      .optional()
      .describe("Area or bar fill pattern."),
  })
  .strict()
  .describe("Non-color encodings that keep the role distinguishable without hue.");

/** Chart fill, readable label color, and optional non-color encoding. */
export const BrandChartRoleSchema = BrandColorRoleSchema.extend({
  encoding: BrandChartEncodingSchema.optional(),
})
  .strict()
  .describe("Chart mark fill with its readable inside-label color.");

/** Maximum number of declared categorical chart roles. */
export const MAX_BRAND_CHART_CATEGORIES = 12;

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
    categorical: z
      .array(BrandChartRoleSchema)
      .min(2)
      .max(MAX_BRAND_CHART_CATEGORIES)
      .optional()
      .describe("Ordered categorical series roles; native chart colors are used when omitted."),
    diverging: z
      .object({
        negative: BrandChartRoleSchema.describe("Values below the reference point."),
        neutral: BrandChartRoleSchema.describe("Values at the reference point."),
        positive: BrandChartRoleSchema.describe("Values above the reference point."),
      })
      .strict()
      .optional()
      .describe("Direction relative to a reference value. Direction does not imply good or bad."),
    status: z
      .object({
        success: BrandChartRoleSchema.describe("Explicit success or healthy state."),
        warning: BrandChartRoleSchema.describe("Explicit warning or at-risk state."),
        error: BrandChartRoleSchema.describe("Explicit error or failed state."),
        info: BrandChartRoleSchema.describe("Explicit informational or neutral state."),
      })
      .strict()
      .optional()
      .describe("Named operational status roles. Brand hues never imply status."),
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
      "Legacy single remote or embedded primary font; ignored when faces are declared.",
    ),
    faces: z
      .array(BrandFontFaceSchema)
      .min(1)
      .max(MAX_BRAND_FONT_FACES)
      .superRefine((faces, context) => {
        const seen = new Set<string>();
        faces.forEach((face, index) => {
          const key = fontFaceKey(face);
          if (seen.has(key)) {
            context.addIssue({
              code: "custom",
              path: [index],
              message: "Duplicate family, weight, and style face.",
            });
          }
          seen.add(key);
        });
      })
      .optional()
      .describe(
        "Authoritative verified font faces. When present, webFont is ignored; unsupported clients keep the stack.",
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

/** Statuses for an asset variant that is present in the package. */
export const BRAND_ASSET_PRESENT_STATUSES = [
  "verified",
  "generated",
  "repaired",
  "placeholder",
] as const;

/** Statuses for an asset variant that is not present in the package. */
export const BRAND_ASSET_MISSING_STATUSES = ["absent", "rejected"] as const;

/** Origin or missing state of one asset variant. */
export const BrandAssetVariantStatusSchema = z
  .enum([...BRAND_ASSET_PRESENT_STATUSES, ...BRAND_ASSET_MISSING_STATUSES])
  .describe(
    "verified: found in brand sources; generated or repaired: produced by an authorized generation or repair step; placeholder: neutral identity fallback; absent: not found; rejected: found but not usable.",
  );

/** Availability and source evidence for one asset variant. */
export const BrandAssetVariantEvidenceSchema = z
  .object({
    status: BrandAssetVariantStatusSchema,
    source: z
      .url()
      .optional()
      .describe("Original asset location before normalization or embedding."),
    page: z.url().optional().describe("Page whose markup or metadata referenced the asset."),
  })
  .strict()
  .describe("Availability and provenance of one asset variant.");

const presentAssetStatuses: ReadonlySet<string> = new Set(BRAND_ASSET_PRESENT_STATUSES);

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
    availability: z
      .object({
        light: BrandAssetVariantEvidenceSchema.describe("Evidence for the light variant."),
        dark: BrandAssetVariantEvidenceSchema.describe("Evidence for the dark variant."),
      })
      .strict()
      .optional()
      .describe(
        "Per-variant availability. When omitted, legacy behavior applies and dark falls back to light.",
      ),
  })
  .strict()
  .superRefine((asset, context) => {
    if (!asset.availability) return;
    if (!presentAssetStatuses.has(asset.availability.light.status)) {
      context.addIssue({
        code: "custom",
        path: ["availability", "light", "status"],
        message: "The light variant is present, so its status must describe a present asset.",
      });
    }
    const darkPresent = presentAssetStatuses.has(asset.availability.dark.status);
    if (darkPresent !== (asset.dark !== undefined)) {
      context.addIssue({
        code: "custom",
        path: ["availability", "dark", "status"],
        message: asset.dark
          ? "A dark variant is present, so its status must describe a present asset."
          : "No dark variant is present, so its status must be absent or rejected.",
      });
    }
  })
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
    appearances: BrandAppearancesSchema.optional().describe(
      "Optional complete light and dark color pairs. Legacy colors above remain the identity fallback.",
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
/** Verified remote or embedded font face. */
export type BrandFontFace = z.output<typeof BrandFontFaceSchema>;
/** Complete color pairs for one light or dark appearance. */
export type BrandAppearanceColors = z.output<typeof BrandAppearanceColorsSchema>;
/** Chart fill, readable label color, and optional non-color encoding. */
export type BrandChartRole = z.output<typeof BrandChartRoleSchema>;
/** Semantic chart palette with optional categorical, diverging, and status roles. */
export type BrandChartColors = z.output<typeof BrandChartColorsSchema>;

/** One font file a client should register, with its CSS descriptors. */
export interface BrandFontLoad {
  /** CSS family name. */
  family: string;
  /** Remote HTTPS or embedded data URL. */
  url: string;
  /** Font file format. */
  format: z.output<typeof BrandFontFormatSchema>;
  /** CSS `font-weight` descriptor; omitted for a legacy single font. */
  weight?: string;
  /** CSS `font-style` descriptor; omitted for a legacy single font. */
  style?: z.output<typeof BrandFontStyleSchema>;
  /** Expected SHA-256 digest of the bytes, when the package recorded one. */
  sha256?: string;
}

/**
 * Resolve the font files a client should register. Declared faces are
 * authoritative; the legacy single `webFont` is used only when no faces exist.
 */
export function brandFontLoads(typography: BrandContext["typography"]): BrandFontLoad[] {
  if (typography.faces) {
    return typography.faces.map((face) => ({
      family: face.family,
      url: face.url,
      format: face.format,
      weight:
        typeof face.weight === "number"
          ? String(face.weight)
          : `${face.weight.min} ${face.weight.max}`,
      style: face.style,
      sha256: face.sha256,
    }));
  }
  const webFont = typography.webFont;
  return webFont ? [{ family: webFont.family, url: webFont.url, format: webFont.format }] : [];
}

/** Asset reference chosen for one appearance. */
export interface BrandAssetSelection {
  /** Asset reference to render. */
  source: string;
  /** True when the requested appearance has no variant and another variant is shown. */
  fallback: boolean;
  /** Status recorded for the requested variant, when the package carries availability. */
  status?: z.output<typeof BrandAssetVariantStatusSchema>;
}

/**
 * Choose the asset variant for an appearance. Missing dark variants fall back
 * to the light asset and are reported as a fallback rather than a dark variant.
 */
export function selectBrandAsset(
  asset: BrandAssetSet,
  appearance: "light" | "dark",
): BrandAssetSelection {
  const status = asset.availability?.[appearance].status;
  if (appearance === "dark" && asset.dark) {
    return { source: asset.dark, fallback: false, ...(status ? { status } : {}) };
  }
  return {
    source: asset.light,
    fallback: appearance === "dark",
    ...(status ? { status } : {}),
  };
}

/** Validate input and fill every dbx tools default. */
export function parseBrandContext(input: unknown = {}): BrandContext {
  return BrandContextSchema.parse(input);
}

/** Canonical dbx tools brand context with all schema defaults resolved. */
export const defaultBrandContext: BrandContext = parseBrandContext({
  tagline: "Practical tools for Databricks builders.",
});
