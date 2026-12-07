/** Browser-safe presentation wire contracts, composed from the engine's native schemas. */
import {
  deckSchema,
  slideSchema,
  type DeckDocument,
} from "@dbx-tools/presentation-engine-schema/deck";
import { slugSchema } from "@dbx-tools/presentation-engine-schema/ids";
import { mutationSchema, type Mutation } from "@dbx-tools/presentation-engine-schema/mutations";
import { z } from "zod";

function rejectUnsupportedContent(
  value: unknown,
  context: z.RefinementCtx,
  path: (string | number)[],
): void {
  if (Array.isArray(value)) {
    value.forEach((child, index) => rejectUnsupportedContent(child, context, [...path, index]));
  } else if (value !== null && typeof value === "object") {
    const record = value as Record<string, unknown>;
    if (record.type === "html" || record.type === "material") {
      context.addIssue({
        code: "custom",
        path,
        message: "Executable HTML and shader blocks are not supported.",
      });
    } else {
      for (const [name, child] of Object.entries(record)) {
        rejectUnsupportedContent(child, context, [...path, name]);
      }
    }
  }
}

/** Native editable document with its keyed slides. */
export const PresentationDocumentSchema: z.ZodType<DeckDocument> = z
  .strictObject({
    deck: deckSchema.describe("Native deck metadata and assets."),
    slides: z.record(z.string(), slideSchema).describe("Native slides keyed by their identifiers."),
  })
  .superRefine((document, context) => {
    if (document.deck.html !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["deck", "html"],
        message: "Executable slide HTML is not supported.",
      });
    }
    for (const [assetId, asset] of Object.entries(document.deck.assets)) {
      if (asset.source.kind === "material" || asset.source.kind === "capture") {
        context.addIssue({
          code: "custom",
          path: ["deck", "assets", assetId, "source"],
          message: "Material and remote capture assets are not supported.",
        });
      }
    }
    for (const [slideId, slide] of Object.entries(document.slides)) {
      if (slide.html !== undefined) {
        context.addIssue({
          code: "custom",
          path: ["slides", slideId, "html"],
          message: "Executable slide HTML is not supported.",
        });
      }
      rejectUnsupportedContent(slide, context, ["slides", slideId]);
    }
  })
  .describe("Editable native presentation document without executable HTML or shader content.");
export type PresentationDocument = z.infer<typeof PresentationDocumentSchema>;

/** A resource reference, never an authorization token or direct filesystem path. */
export const PresentationReferenceSchema = z
  .strictObject({
    id: slugSchema
      .max(128)
      .describe("Opaque native presentation identifier within the caller's scope."),
    revision: z.number().int().nonnegative().describe("Accepted immutable revision number."),
  })
  .describe("Authorized presentation revision reference.");
export type PresentationReference = z.infer<typeof PresentationReferenceSchema>;

/** Host-authorized scope supplied by request context, never by a document payload. */
export const PresentationScopeSchema = z
  .string()
  .min(1)
  .max(128)
  .describe("Host authorization scope for presentation content and metadata.");
export type PresentationScope = z.infer<typeof PresentationScopeSchema>;

/** Caller-supplied idempotency identity, independent of an editor mount. */
export const PresentationRequestIdSchema = z
  .uuid()
  .describe("Unique request identifier for one payload.");

/** A revision-checked native mutation request. */
export const PresentationMutationSchema: z.ZodType<{
  presentation: PresentationReference;
  requestId: string;
  mutations: Mutation[];
}> = z
  .strictObject({
    presentation: PresentationReferenceSchema.describe("Presentation and base revision to edit."),
    requestId: PresentationRequestIdSchema.describe(
      "Idempotency identifier for this exact payload.",
    ),
    mutations: z
      .array(mutationSchema)
      .min(1)
      .max(100)
      .describe("Native element and slide mutations."),
  })
  .superRefine((request, context) => {
    request.mutations.forEach((mutation, index) => {
      if (
        (mutation.op === "slide.set" ||
          mutation.op === "deck.set" ||
          mutation.op === "block.set") &&
        (mutation.path === "/html" ||
          mutation.path.startsWith("/html/") ||
          (mutation.path === "/type" && mutation.value === "html"))
      ) {
        context.addIssue({
          code: "custom",
          path: ["mutations", index, "path"],
          message: "Executable slide HTML is not supported.",
        });
      }
      if (
        mutation.op === "asset.set" &&
        (mutation.asset.source.kind === "material" || mutation.asset.source.kind === "capture")
      ) {
        context.addIssue({
          code: "custom",
          path: ["mutations", index, "asset", "source"],
          message: "Material and remote capture assets are not supported.",
        });
      }
      if (
        (mutation.op === "block.insert" &&
          (mutation.block.type === "html" || mutation.block.type === "material")) ||
        ((mutation.op === "slide.insert" || mutation.op === "slide.replace") &&
          mutation.slide.html !== undefined)
      ) {
        context.addIssue({
          code: "custom",
          path: ["mutations", index],
          message: "Executable HTML and shader blocks are not supported.",
        });
      }
      if (
        mutation.op === "slide.insert" ||
        mutation.op === "slide.replace" ||
        mutation.op === "block.insert"
      ) {
        rejectUnsupportedContent(
          mutation.op === "block.insert" ? mutation.block : mutation.slide,
          context,
          ["mutations", index],
        );
      }
    });
  })
  .describe("Request to apply native presentation mutations atomically.");
export type PresentationMutation = z.infer<typeof PresentationMutationSchema>;

/** Stable result for accepted or conflicting writes. */
export const PresentationMutationResultSchema: z.ZodType<
  | { status: "accepted"; presentation: PresentationReference; inverse?: Mutation[] }
  | { status: "conflict"; presentation: PresentationReference }
> = z
  .discriminatedUnion("status", [
    z.strictObject({
      status: z.literal("accepted").describe("The revision was committed."),
      presentation: PresentationReferenceSchema.describe("New accepted revision."),
      inverse: z
        .array(mutationSchema)
        .optional()
        .describe("Native inverse for a revision-checked undo of this edit."),
    }),
    z.strictObject({
      status: z.literal("conflict").describe("The base revision is no longer current."),
      presentation: PresentationReferenceSchema.describe("Current accepted revision."),
    }),
  ])
  .describe("Revision-checked mutation result.");
export type PresentationMutationResult = z.infer<typeof PresentationMutationResultSchema>;

/** Undo one accepted write only while it remains the current head. */
export const PresentationUndoSchema = z
  .strictObject({
    presentation: PresentationReferenceSchema.describe(
      "Accepted revision to undo; must still be current.",
    ),
    sourceRequestId: PresentationRequestIdSchema.describe(
      "Request identifier of the accepted edit.",
    ),
    requestId: PresentationRequestIdSchema.describe(
      "Idempotency identifier for this undo payload.",
    ),
  })
  .describe("Request a revision-safe native inverse undo.");
export type PresentationUndo = z.infer<typeof PresentationUndoSchema>;

/** Accepted revision content and its stable reference. */
export const PresentationRevisionSchema = z
  .strictObject({
    presentation: PresentationReferenceSchema.describe("Authorized accepted revision."),
    document: PresentationDocumentSchema.describe("Validated native document at that revision."),
  })
  .describe("Accepted immutable presentation revision.");
export type PresentationRevision = z.infer<typeof PresentationRevisionSchema>;

/** Initial creation uses the same native document schema as subsequent revisions. */
export const PresentationCreateSchema = z
  .strictObject({
    requestId: PresentationRequestIdSchema.describe(
      "Idempotency identifier for the creation payload.",
    ),
    document: PresentationDocumentSchema.describe(
      "Native editable document starting at revision zero.",
    ),
  })
  .describe("Request to create a presentation in the host-authorized scope.");
export type PresentationCreate = z.infer<typeof PresentationCreateSchema>;

/** Read access is resolved against the caller's scope, not a client-supplied path. */
export const PresentationInspectSchema = z
  .strictObject({
    id: PresentationReferenceSchema.shape.id.describe("Opaque presentation identifier to inspect."),
  })
  .describe("Request to read the current authorized presentation revision.");
export type PresentationInspect = z.infer<typeof PresentationInspectSchema>;

/** Portable quality feedback, distinct from the engine's file-level validation issues. */
export const PresentationFindingSchema = z
  .strictObject({
    code: z
      .string()
      .min(1)
      .max(80)
      .describe("Stable presentation-quality or capability finding code."),
    severity: z
      .enum(["error", "warning", "info"])
      .describe("Whether the finding blocks publication."),
    message: z.string().min(1).max(2000).describe("Actionable explanation of the finding."),
    slideId: z
      .string()
      .min(1)
      .optional()
      .describe("Affected native slide identifier, when applicable."),
    objectId: z
      .string()
      .min(1)
      .optional()
      .describe("Affected native object identifier, when applicable."),
  })
  .describe("Presentation validation or export-quality finding.");
export type PresentationFinding = z.infer<typeof PresentationFindingSchema>;

/** A dry run never carries an accepted new revision. */
export const PresentationMutationPreviewSchema = z
  .strictObject({
    base: PresentationReferenceSchema.describe("Current accepted revision used for the preview."),
    affectedSlideIds: z
      .array(z.string().min(1))
      .describe("Slides touched by the proposed native mutations."),
    affectedObjectIds: z
      .array(z.string().min(1))
      .describe("Native block or asset identifiers touched by the proposed mutations."),
    findings: z
      .array(PresentationFindingSchema)
      .describe("Validation and quality findings for the candidate."),
  })
  .describe("Non-persisted native mutation preview.");
export type PresentationMutationPreview = z.infer<typeof PresentationMutationPreviewSchema>;

/** Native structural findings for the current authorized revision. */
export const PresentationValidationSchema = z
  .strictObject({
    presentation: PresentationReferenceSchema.describe("Accepted revision that was checked."),
    findings: z
      .array(PresentationFindingSchema)
      .describe("Structural and presentation-quality findings."),
  })
  .describe("Validation result for one accepted presentation revision.");
export type PresentationValidation = z.infer<typeof PresentationValidationSchema>;

/** Durable artifact identifiers do not contain a URL or a filesystem path. */
export const PresentationArtifactManifestSchema = z
  .strictObject({
    id: z.uuid().describe("Opaque artifact identifier resolved and authorized by the host."),
    presentation: PresentationReferenceSchema.describe("Immutable accepted source revision."),
    format: z.enum(["pptx", "pdf", "html", "native"]).describe("Portable artifact format."),
    filename: z
      .string()
      .min(1)
      .max(255)
      .regex(/^[^/\\]+$/)
      .describe("Download filename without path separators."),
    mediaType: z.string().min(1).max(128).describe("MIME type for the complete artifact."),
    size: z.number().int().positive().describe("Complete artifact size in bytes."),
    sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .describe("SHA-256 digest of the persisted artifact bytes."),
    findings: z
      .array(PresentationFindingSchema)
      .default([])
      .describe("Format-specific fidelity and validation findings."),
  })
  .describe("Complete host-authorized presentation artifact reference and report.");
export type PresentationArtifactManifest = z.infer<typeof PresentationArtifactManifestSchema>;

/** Durable host operation identity; authorization scope remains request context. */
export const PresentationOperationReferenceSchema = z
  .strictObject({
    id: z.uuid().describe("Opaque durable presentation operation identifier."),
  })
  .describe("Presentation operation reference.");
export type PresentationOperationReference = z.infer<typeof PresentationOperationReferenceSchema>;

/** Scoped operation status without workflow internals or storage paths. */
export const PresentationOperationStatusSchema = z
  .strictObject({
    operation: PresentationOperationReferenceSchema,
    state: z
      .enum(["pending", "running", "succeeded", "failed", "cancelled"])
      .describe("Current host-managed operation state."),
    attempt: z.number().int().nonnegative().describe("Current fenced execution attempt."),
    workflowId: z
      .string()
      .min(1)
      .optional()
      .describe("Host workflow run identity when registration has completed."),
  })
  .describe("Authorized presentation operation status.");
export type PresentationOperationStatus = z.infer<typeof PresentationOperationStatusSchema>;
