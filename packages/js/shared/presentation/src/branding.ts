/** Presentation-only semantic bindings on the portable BrandContext extension boundary. */
import {
  BrandContextSchema,
  BrandColorsSchema,
  BrandTypographySchema,
  type BrandContext,
} from "@dbx-tools/shared-core";
import { z } from "zod";
import { PresentationFindingSchema, type PresentationFinding } from "./contracts.ts";

const colorRole = BrandColorsSchema.unwrap().omit({ chart: true }).keyof();

/** Color pairings are explicit; arbitrary hex values never enter the extension. */
export const PresentationColorPairSchema = z
  .strictObject({
    surface: colorRole.describe("Existing brand color token for the panel surface."),
    foreground: colorRole.describe("Existing brand color token for readable text."),
    rule: colorRole.describe("Existing brand color token for separators and borders."),
  })
  .describe("Semantic presentation surface, text, and rule binding.");

/** Version-one policy layered onto the existing portable brand fields. */
export const PresentationBrandExtensionSchema = z
  .strictObject({
    version: z.literal(1).describe("Presentation extension contract version."),
    canvas: PresentationColorPairSchema.describe("Base slide surface and foreground pairing."),
    accentPanel: PresentationColorPairSchema.optional().describe(
      "Optional editorial accent panel pairing.",
    ),
    chartSequence: z
      .array(colorRole)
      .min(1)
      .max(8)
      .optional()
      .describe("Existing brand color tokens ordered for chart series."),
    logoVariant: z
      .enum(["light", "dark"])
      .optional()
      .describe("Existing logo asset variant selected for the layout."),
    fonts: z
      .strictObject({
        display: z
          .string()
          .min(1)
          .optional()
          .describe("Display font family from the brand or an explicit substitute."),
        body: z
          .string()
          .min(1)
          .optional()
          .describe("Body font family from the brand or an explicit substitute."),
        code: z
          .string()
          .min(1)
          .optional()
          .describe("Code font family from the brand or an explicit substitute."),
        substitutions: z
          .record(z.string().min(1), z.string().min(1))
          .optional()
          .describe("Explicit requested family to available-family substitutions."),
      })
      .optional()
      .describe("Presentation-specific roles and explicit font substitutions."),
  })
  .describe("Optional versioned presentation policy within BrandContext.extensions.");
export type PresentationBrandExtension = z.infer<typeof PresentationBrandExtensionSchema>;

/** Validated base brand and typed extension, preserving unrelated namespaces. */
export interface PresentationBrand {
  readonly context: BrandContext;
  readonly extension: PresentationBrandExtension;
}

/** Available host font metadata used for preview and export resolution. */
export interface PresentationFontAsset {
  readonly family: string;
  readonly exportEligible: boolean;
}

/** Host-resolved identity artwork metadata; bytes remain in the authorized asset store. */
export interface PresentationLogoAsset {
  readonly reference: string;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
}

/** Inputs resolved by the host without exposing filesystem paths to the brand contract. */
export interface PresentationBrandResources {
  readonly fonts?: readonly PresentationFontAsset[];
  readonly logos?: Readonly<Record<string, PresentationLogoAsset>>;
}

const ResolvedPresentationFontSchema = z
  .strictObject({
    requested: z.string().min(1).describe("Authored font family requested by the brand."),
    resolved: z.string().min(1).optional().describe("Available family selected for rendering."),
    substituted: z
      .boolean()
      .describe("Whether an explicit configured substitution changed the requested family."),
    exportEligible: z
      .boolean()
      .describe("Whether the resolved font may be used by portable export."),
  })
  .describe("Resolved presentation font role.");

const ResolvedPresentationLogoSchema = z
  .strictObject({
    variant: z.enum(["light", "dark"]).describe("Supplied logo variant selected for the surface."),
    reference: z.string().min(1).describe("Original authorized brand asset reference."),
    sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional()
      .describe("Digest of the resolved authentic logo bytes."),
    width: z.number().positive().optional().describe("Intrinsic logo width."),
    height: z.number().positive().optional().describe("Intrinsic logo height."),
  })
  .describe("Selected supplied logo variant without recoloring or fabrication.");

/** Persistable semantic resolution retains authored bindings separately from resolved values. */
export const ResolvedPresentationBrandSchema = z
  .strictObject({
    name: z.string().min(1).describe("Source portable brand name."),
    bindings: PresentationBrandExtensionSchema.describe("Authored semantic presentation bindings."),
    baseTypography: BrandTypographySchema.describe(
      "Authored typography before role resolution or substitution.",
    ),
    colors: z
      .strictObject({
        canvas: z.strictObject({
          surface: z.string(),
          foreground: z.string(),
          rule: z.string(),
        }),
        accentPanel: z
          .strictObject({
            surface: z.string(),
            foreground: z.string(),
            rule: z.string(),
          })
          .optional(),
        chartSequence: z.array(z.string()).min(1),
      })
      .describe("Resolved semantic colors."),
    fonts: z
      .strictObject({
        display: ResolvedPresentationFontSchema,
        body: ResolvedPresentationFontSchema,
        code: ResolvedPresentationFontSchema,
      })
      .describe("Resolved font roles and explicit substitutions."),
    logo: ResolvedPresentationLogoSchema.optional().describe(
      "Selected supplied logo and intrinsic metadata.",
    ),
    findings: z
      .array(PresentationFindingSchema)
      .describe("Actionable resolution and portability findings."),
  })
  .describe("Resolved presentation identity derived from authored portable brand intent.");
export type ResolvedPresentationBrand = z.infer<typeof ResolvedPresentationBrandSchema>;

/** Parse a generated or authored BrandContext without changing its core schema. */
export function parsePresentationBrand(input: unknown): PresentationBrand {
  const context = BrandContextSchema.parse(input);
  const defaultExtension = {
    version: 1,
    canvas: { surface: "background", foreground: "foreground", rule: "border" },
  };
  const extension = PresentationBrandExtensionSchema.parse(
    Object.hasOwn(context.extensions, "presentation")
      ? context.extensions.presentation
      : defaultExtension,
  );
  return { context, extension };
}

function firstFamily(stack: string): string {
  return stack
    .split(",")[0]!
    .trim()
    .replace(/^['"]|['"]$/g, "");
}

/** Relative luminance for a validated three-, six-, or eight-digit brand color. */
export function presentationColorLuminance(color: string): number {
  const value = color.slice(1, color.length === 4 ? 4 : 7);
  const channels =
    value.length === 3
      ? [...value].map((digit) => Number.parseInt(`${digit}${digit}`, 16) / 255)
      : [0, 2, 4].map((index) => Number.parseInt(value.slice(index, index + 2), 16) / 255);
  const linear = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

/** WCAG contrast ratio for two validated brand colors. */
export function presentationContrastRatio(first: string, second: string): number {
  const light = Math.max(presentationColorLuminance(first), presentationColorLuminance(second));
  const dark = Math.min(presentationColorLuminance(first), presentationColorLuminance(second));
  return (light + 0.05) / (dark + 0.05);
}

/** Resolve only declared tokens; quality validation evaluates contrast separately. */
export function resolvePresentationColors(brand: PresentationBrand): {
  canvas: { surface: string; foreground: string; rule: string };
  accentPanel?: { surface: string; foreground: string; rule: string };
  chartSequence: string[];
} {
  const colors = brand.context.colors;
  const resolve = (pair: z.infer<typeof PresentationColorPairSchema>) => ({
    surface: colors[pair.surface],
    foreground: colors[pair.foreground],
    rule: colors[pair.rule],
  });
  return {
    canvas: resolve(brand.extension.canvas),
    ...(brand.extension.accentPanel ? { accentPanel: resolve(brand.extension.accentPanel) } : {}),
    chartSequence: (brand.extension.chartSequence ?? ["primary", "accent", "muted"]).map(
      (role) => colors[role],
    ),
  };
}

/** Resolve semantic color, font, and logo roles without changing authored content or geometry. */
export function resolvePresentationBrand(
  brand: PresentationBrand,
  resources: PresentationBrandResources = {},
): ResolvedPresentationBrand {
  const colors = resolvePresentationColors(brand);
  const findings: PresentationFinding[] = [];
  const checkContrast = (name: string, pair: { surface: string; foreground: string }): void => {
    const ratio = presentationContrastRatio(pair.surface, pair.foreground);
    if (ratio < 4.5) {
      findings.push(
        PresentationFindingSchema.parse({
          code: "foreground_contrast",
          severity: "error",
          message: `${name} foreground contrast is ${ratio.toFixed(2)}:1; at least 4.5:1 is required.`,
        }),
      );
    }
  };
  checkContrast("Canvas", colors.canvas);
  if (colors.accentPanel) checkContrast("Accent panel", colors.accentPanel);
  const availableFonts = new Map((resources.fonts ?? []).map((font) => [font.family, font]));
  const substitutions = brand.extension.fonts?.substitutions ?? {};
  const primaryFamily =
    brand.context.typography.webFont?.family ?? firstFamily(brand.context.typography.sans);
  const requested = {
    display:
      brand.extension.fonts?.display ??
      (brand.context.typography.display
        ? firstFamily(brand.context.typography.display)
        : primaryFamily),
    body: brand.extension.fonts?.body ?? primaryFamily,
    code: brand.extension.fonts?.code ?? firstFamily(brand.context.typography.mono),
  };
  const resolveFont = (
    role: keyof typeof requested,
  ): z.infer<typeof ResolvedPresentationFontSchema> => {
    const requestedFamily = requested[role];
    const direct = availableFonts.get(requestedFamily);
    const substituteFamily = substitutions[requestedFamily];
    const substitute = substituteFamily ? availableFonts.get(substituteFamily) : undefined;
    const resolved = direct ?? substitute;
    if (!resolved) {
      findings.push(
        PresentationFindingSchema.parse({
          code: "font_unavailable",
          severity: "error",
          message: `Font ${requestedFamily} is unavailable for the ${role} role; provide the asset or an explicit substitution.`,
        }),
      );
    } else if (!resolved.exportEligible) {
      findings.push(
        PresentationFindingSchema.parse({
          code: "font_export_ineligible",
          severity: "warning",
          message: `Font ${resolved.family} is available for preview but is not eligible for portable export.`,
        }),
      );
    }
    return {
      requested: requestedFamily,
      ...(resolved ? { resolved: resolved.family } : {}),
      substituted: Boolean(resolved && resolved.family !== requestedFamily),
      exportEligible: resolved?.exportEligible ?? false,
    };
  };

  const preferredVariant =
    brand.extension.logoVariant ??
    (presentationColorLuminance(colors.canvas.surface) < 0.5 ? "dark" : "light");
  const logoReference = brand.context.assets.logo[preferredVariant];
  if (!logoReference) {
    findings.push(
      PresentationFindingSchema.parse({
        code: "logo_variant_unavailable",
        severity: "error",
        message: `The ${preferredVariant} logo variant is not supplied by ${brand.context.name}.`,
      }),
    );
  }
  const logoMetadata = logoReference ? resources.logos?.[logoReference] : undefined;
  return ResolvedPresentationBrandSchema.parse({
    name: brand.context.name,
    bindings: brand.extension,
    baseTypography: brand.context.typography,
    colors,
    fonts: {
      display: resolveFont("display"),
      body: resolveFont("body"),
      code: resolveFont("code"),
    },
    ...(logoReference
      ? {
          logo: {
            variant: preferredVariant,
            reference: logoReference,
            ...(logoMetadata
              ? {
                  sha256: logoMetadata.sha256,
                  width: logoMetadata.width,
                  height: logoMetadata.height,
                }
              : {}),
          },
        }
      : {}),
    findings,
  });
}
