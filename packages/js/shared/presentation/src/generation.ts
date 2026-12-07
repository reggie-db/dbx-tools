/** Browser-safe native presentation generation workflow contracts. */
import { BrandContextSchema } from "@dbx-tools/shared-core";
import { z } from "zod";
import {
  PresentationFindingSchema,
  PresentationMutationResultSchema,
  PresentationOperationReferenceSchema,
  PresentationOperationStatusSchema,
  PresentationReferenceSchema,
  PresentationRequestIdSchema,
} from "./contracts.ts";
import { DEFAULT_PRESENTATION_LAYOUT_PACK, PresentationLayoutPackSchema } from "./layouts.ts";

/** Generation request resolved by the host's configured model context. */
export const PresentationGenerationRequestSchema = z
  .strictObject({
    operationId: z.uuid().describe("Durable operation identity."),
    requestId: PresentationRequestIdSchema.describe("Publication idempotency identity."),
    brief: z.string().trim().min(1).max(20_000).describe("Presentation purpose and content brief."),
    brand: BrandContextSchema.describe("Selected portable brand context."),
    layoutPack: PresentationLayoutPackSchema.default(DEFAULT_PRESENTATION_LAYOUT_PACK).describe(
      "Selected versioned native layout pack.",
    ),
    presentation: PresentationReferenceSchema.optional().describe(
      "Existing accepted base revision when generation edits a presentation.",
    ),
  })
  .describe("Generate or revise an editable native presentation.");
export type PresentationGenerationRequest = z.infer<typeof PresentationGenerationRequestSchema>;

/** Validated generation publication result. */
export const PresentationGenerationResultSchema = z
  .strictObject({
    result: PresentationMutationResultSchema,
    findings: z.array(PresentationFindingSchema),
  })
  .describe("Native presentation generation result and validation findings.");
export type PresentationGenerationResult = z.infer<typeof PresentationGenerationResultSchema>;

export const PresentationGenerationStatusSchema = PresentationOperationReferenceSchema.describe(
  "Read one authorized presentation generation operation.",
);

export const PresentationGenerationCancelSchema = PresentationOperationReferenceSchema.describe(
  "Cancel one authorized presentation generation operation.",
);

export const PresentationGenerationStartResultSchema = PresentationOperationStatusSchema.describe(
  "Durable presentation generation operation status.",
);
