/** Browser-safe presentation operation contracts shared by host tools and UI requests. */
import { BrandContextSchema } from "@dbx-tools/shared-core";
import { z } from "zod";
import { ResolvedPresentationBrandSchema } from "./branding.ts";
import {
  PresentationArtifactManifestSchema,
  PresentationMutationResultSchema,
  PresentationReferenceSchema,
  PresentationRequestIdSchema,
  PresentationRevisionSchema,
} from "./contracts.ts";
import { PresentationComponentKindSchema, PresentationLayoutPackSchema } from "./layouts.ts";

export const PresentationComponentDiscoverySchema = z
  .strictObject({
    kind: PresentationComponentKindSchema.optional().describe(
      "Optional reusable composition kind filter.",
    ),
  })
  .describe("Discover native presentation layouts and components.");
export type PresentationComponentDiscovery = z.infer<typeof PresentationComponentDiscoverySchema>;

export const PresentationBrandPreviewSchema = z
  .strictObject({
    brand: BrandContextSchema.describe("Portable brand context to resolve without persisting."),
  })
  .describe("Preview semantic presentation brand resolution.");
export type PresentationBrandPreview = z.infer<typeof PresentationBrandPreviewSchema>;

export const PresentationBrandApplySchema = z
  .strictObject({
    presentation: PresentationReferenceSchema.describe("Current accepted base revision."),
    requestId: PresentationRequestIdSchema.describe("Idempotency identifier for this brand apply."),
    brand: BrandContextSchema.describe("Portable brand context to apply through revision checks."),
  })
  .describe("Apply a resolved presentation brand to the current revision.");
export type PresentationBrandApply = z.infer<typeof PresentationBrandApplySchema>;

export const PresentationOpenSchema = z
  .strictObject({
    id: PresentationReferenceSchema.shape.id.describe("Authorized presentation identifier."),
    mode: z
      .enum(["edit", "present"])
      .default("edit")
      .describe("Host surface requested for the presentation."),
  })
  .describe("Open or present the current authorized presentation.");
export type PresentationOpen = z.infer<typeof PresentationOpenSchema>;

/** Link to an authorized presentation managed by a separate native host. */
export const PresentationOpenLinkSchema = z
  .strictObject({
    presentation: PresentationReferenceSchema.describe("Saved presentation and current revision."),
    mode: PresentationOpenSchema.shape.mode,
    title: z.string().min(1).describe("Current title reported by the presentation host."),
    href: z
      .string()
      .regex(/^\/(?!\/)/)
      .describe("Host-owned in-app URL for this saved presentation."),
  })
  .describe("Authorized link to a native presentation without copying its document.");
export type PresentationOpenLink = z.infer<typeof PresentationOpenLinkSchema>;

export const PresentationArtifactResolveSchema = z
  .strictObject({
    id: z.uuid().describe("Authorized durable artifact identifier."),
  })
  .describe("Resolve a retained presentation artifact.");
export type PresentationArtifactResolve = z.infer<typeof PresentationArtifactResolveSchema>;

export const PresentationComponentDiscoveryResultSchema = PresentationLayoutPackSchema.describe(
  "Discovered native layout pack and components.",
);
export const PresentationBrandPreviewResultSchema = ResolvedPresentationBrandSchema.describe(
  "Resolved non-persisted presentation brand preview.",
);
export const PresentationBrandApplyResultSchema = PresentationMutationResultSchema.describe(
  "Revision-checked brand application result.",
);
export const PresentationOpenResultSchema = z
  .strictObject({
    mode: z.enum(["edit", "present"]),
    revision: PresentationRevisionSchema,
  })
  .describe("Authorized current presentation and requested host surface.");
export const PresentationArtifactResolveResultSchema = PresentationArtifactManifestSchema.describe(
  "Authorized retained artifact manifest.",
);
