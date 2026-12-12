/**
 * Model-facing profile contract and AppKit tool description for researched
 * brand generation. Browser-safe request, event, and package contracts are
 * owned by `@dbx-tools/shared-generator`.
 *
 * @module
 */

import {
  BrandColorsSchema,
  BrandRemoteWebFontSchema,
  BrandTypographySchema,
  BrandVoiceSchema,
  toDescription,
} from "@dbx-tools/shared-core";
import { type BrandGenerationRequest } from "@dbx-tools/shared-generator";
import { z } from "zod";

const nonBlankString = z.string().trim().min(1);
const brandColors = BrandColorsSchema.unwrap();

/** Extract the first web address or bare domain from a free-form brand brief. */
function _promptWebsite(prompt: string): string | undefined {
  for (const part of prompt.split(/\s+/)) {
    const token = part.replace(/^[("'[<{]+|[)"'\]}>.,;:!?]+$/g, "");
    if (!/^https?:\/\//i.test(token) && !/^(?:www\.)?[\w-]+(?:\.[\w-]+)+(?:\/\S*)?$/i.test(token)) {
      continue;
    }
    try {
      const url = new URL(/^https?:\/\//i.test(token) ? token : `https://${token}`);
      if (url.protocol !== "http:" && url.protocol !== "https:") continue;
      url.protocol = "https:";
      url.hash = "";
      return url.toString();
    } catch {
      continue;
    }
  }
  return undefined;
}

/** Infer structured hints from a free-form brand brief without discarding it. */
export function normalizeBrandGenerationRequest(
  request: BrandGenerationRequest,
): BrandGenerationRequest {
  if (request.website || !request.prompt) return request;
  const website = _promptWebsite(request.prompt);
  return website ? { ...request, website } : request;
}

/** Resolve the human-readable subject from a validated brand request. */
export function brandRequestSubject(request: BrandGenerationRequest): string {
  return request.name ?? request.prompt!;
}

/** Description shared by the native AppKit brand-generation tool. */
export const GENERATE_BRAND_TOOL_DESCRIPTION = toDescription(`
  Research an organization or product from a free-form brand brief and generate
  a portable branding package. The result includes a validated BrandContext for
  application and email presentation plus the sources used. Names, official
  websites, domains, and disambiguating context may be included in the brief.
`);

/**
 * Structured model output before deterministic asset references and schema
 * metadata are attached.
 */
export const GeneratedBrandProfileSchema = z
  .object({
    name: nonBlankString.describe("Canonical display name supported by the sources."),
    shortName: nonBlankString.describe("Compact brand name suitable for constrained UI."),
    tagline: nonBlankString.describe("Short brand line suitable for a header or metadata."),
    description: nonBlankString.describe("Plain-language description of the brand."),
    colors: brandColors
      .pick({ appearances: true })
      .extend({
        primary: brandColors.shape.primary.removeDefault().describe("Primary identity color."),
        primaryHover: brandColors.shape.primaryHover
          .removeDefault()
          .describe("Accessible hover or pressed color for the primary color."),
        accent: brandColors.shape.accent.removeDefault().describe("Secondary accent color."),
        foreground: brandColors.shape.foreground
          .removeDefault()
          .describe("Default high-contrast text and mark color."),
        background: brandColors.shape.background
          .removeDefault()
          .describe("Default page background."),
        surface: brandColors.shape.surface
          .removeDefault()
          .describe("Secondary surface background."),
        muted: brandColors.shape.muted
          .removeDefault()
          .describe("Muted text color with readable contrast."),
        border: brandColors.shape.border.removeDefault().describe("Default border color."),
      })
      .strict()
      .describe("Usable interface palette based on the researched identity."),
    typography: BrandTypographySchema.unwrap()
      .pick({ sans: true, mono: true, display: true })
      .extend({
        sans: BrandTypographySchema.unwrap().shape.sans.removeDefault(),
        mono: BrandTypographySchema.unwrap().shape.mono.removeDefault(),
        webFont: BrandRemoteWebFontSchema.optional(),
      })
      .describe("Brand-compatible CSS font stacks and optional verified primary font asset."),
    voice: BrandVoiceSchema.unwrap()
      .extend({
        audience: BrandVoiceSchema.unwrap().shape.audience.removeDefault(),
        tone: BrandVoiceSchema.unwrap().shape.tone.removeDefault(),
        principles: BrandVoiceSchema.unwrap().shape.principles.removeDefault(),
        avoid: BrandVoiceSchema.unwrap().shape.avoid.removeDefault(),
      })
      .describe("Evidence-based writing voice guidance."),
    links: z
      .object({
        website: z.string().url().describe("Official brand website."),
        repository: z.string().url().optional().describe("Official source repository, if any."),
        documentation: z
          .string()
          .url()
          .optional()
          .describe("Official documentation site, if distinct from the website."),
      })
      .strict()
      .describe("Verified first-party brand links."),
  })
  .strict()
  .describe("Evidence-based brand profile produced by the synthesis model.");

/** Structured model output before deterministic package assembly. */
export type GeneratedBrandProfile = z.infer<typeof GeneratedBrandProfileSchema>;
