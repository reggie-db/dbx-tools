/** Browser-safe presentation export workflow contracts. */
import { z } from "zod";
import {
  PresentationArtifactManifestSchema,
  PresentationOperationReferenceSchema,
  PresentationOperationStatusSchema,
  PresentationReferenceSchema,
  PresentationRequestIdSchema,
} from "./contracts.ts";

export const PresentationExportFormatSchema = z.enum(["pptx", "pdf", "html", "native"]);

export const PresentationExportRequestSchema = z
  .strictObject({
    operationId: z.uuid().describe("Durable export operation identity."),
    requestId: PresentationRequestIdSchema.describe("Idempotency identity for this export."),
    presentation: PresentationReferenceSchema.describe("Immutable accepted source revision."),
    format: PresentationExportFormatSchema,
    includeNotes: z.boolean().default(true),
  })
  .describe("Start a revision-pinned presentation export.");
export type PresentationExportRequest = z.infer<typeof PresentationExportRequestSchema>;

export const PresentationExportResultSchema = z
  .strictObject({
    artifact: PresentationArtifactManifestSchema,
  })
  .describe("Completed durable presentation export.");

export const PresentationExportStatusSchema = PresentationOperationReferenceSchema.describe(
  "Read one authorized presentation export operation.",
);
export const PresentationExportCancelSchema = PresentationOperationReferenceSchema.describe(
  "Cancel one authorized presentation export operation.",
);
export const PresentationExportStartResultSchema = PresentationOperationStatusSchema.describe(
  "Durable presentation export operation status.",
);
