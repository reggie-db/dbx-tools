/** Portable quality evidence and deterministic presentation findings. */
import { z } from "zod";
import { PresentationFindingSchema, type PresentationFinding } from "./contracts.ts";
import { PresentationFrameSchema, type PresentationFrame } from "./layouts.ts";

const MeasuredPresentationObjectSchema = z
  .strictObject({
    id: z.string().min(1).describe("Native object identifier."),
    kind: z
      .enum(["text", "shape", "image", "table", "chart", "diagram", "logo", "footer-rule"])
      .describe("Measured native object category."),
    frame: PresentationFrameSchema.describe("Rendered object frame."),
    contentFrame: PresentationFrameSchema.optional().describe(
      "Measured content bounds for text-fit validation.",
    ),
    baseline: z.number().optional().describe("Measured alignment baseline."),
    alignmentGroup: z.string().min(1).optional().describe("Declared shared baseline group."),
    intentionalOverlapWith: z
      .array(z.string().min(1))
      .default([])
      .describe("Object ids this object intentionally overlaps."),
    tokenResolved: z.boolean().default(true).describe("Whether semantic tokens resolved."),
    fontFamily: z.string().min(1).optional().describe("Resolved font family."),
    fontAvailable: z.boolean().optional().describe("Whether the resolved family is available."),
    fontExportEligible: z
      .boolean()
      .optional()
      .describe("Whether the resolved family is export eligible."),
  })
  .describe("Renderer measurement for one native presentation object.");

/** Renderer-produced measurements used to check layout without duplicating the document model. */
export const PresentationQualitySnapshotSchema = z
  .strictObject({
    slideId: z.string().min(1).describe("Measured native slide identifier."),
    canvas: z
      .strictObject({
        width: z.number().positive(),
        height: z.number().positive(),
      })
      .describe("Native canvas bounds."),
    objects: z
      .array(MeasuredPresentationObjectSchema)
      .describe("Measured objects from the native renderer."),
  })
  .describe("Presentation quality measurement snapshot.");
export type PresentationQualitySnapshot = z.infer<typeof PresentationQualitySnapshotSchema>;

function extendsBeyond(inner: PresentationFrame, outer: PresentationFrame): boolean {
  return (
    inner.x < outer.x ||
    inner.y < outer.y ||
    inner.x + inner.width > outer.x + outer.width ||
    inner.y + inner.height > outer.y + outer.height
  );
}

function overlaps(first: PresentationFrame, second: PresentationFrame): boolean {
  return (
    first.x < second.x + second.width &&
    first.x + first.width > second.x &&
    first.y < second.y + second.height &&
    first.y + first.height > second.y
  );
}

/** Convert renderer measurements into actionable, object-linked quality findings. */
export function findPresentationQualityIssues(input: unknown): PresentationFinding[] {
  const snapshot = PresentationQualitySnapshotSchema.parse(input);
  const findings: PresentationFinding[] = [];
  const canvas: PresentationFrame = { x: 0, y: 0, ...snapshot.canvas };
  const footerRule = snapshot.objects.find((object) => object.kind === "footer-rule");

  for (const object of snapshot.objects) {
    const add = (code: string, severity: "error" | "warning", message: string): void => {
      findings.push(
        PresentationFindingSchema.parse({
          code,
          severity,
          message,
          slideId: snapshot.slideId,
          objectId: object.id,
        }),
      );
    };
    if (!object.tokenResolved) {
      add("token_unresolved", "error", "A semantic token did not resolve.");
    }
    if (object.fontAvailable === false) {
      add(
        "font_unavailable",
        "error",
        `Font ${object.fontFamily ?? "unknown"} is unavailable for this object.`,
      );
    } else if (object.fontExportEligible === false) {
      add(
        "font_export_ineligible",
        "warning",
        `Font ${object.fontFamily ?? "unknown"} is not eligible for portable export.`,
      );
    }
    if (extendsBeyond(object.frame, canvas)) {
      add("object_out_of_bounds", "error", "Object frame extends beyond the slide canvas.");
    }
    if (object.contentFrame && extendsBeyond(object.contentFrame, object.frame)) {
      add("text_fit", "error", "Measured content does not fit its declared object frame.");
    }
    if (
      object.kind === "logo" &&
      footerRule &&
      object.frame.y + object.frame.height > footerRule.frame.y
    ) {
      add("logo_footer_frame", "error", "Logo crosses the reserved footer rule.");
    }
  }

  const alignmentGroups = new Map<string, typeof snapshot.objects>();
  for (const object of snapshot.objects) {
    if (!object.alignmentGroup || object.baseline === undefined) continue;
    const group = alignmentGroups.get(object.alignmentGroup) ?? [];
    group.push(object);
    alignmentGroups.set(object.alignmentGroup, group);
  }
  for (const [group, objects] of alignmentGroups) {
    const baselines = objects.map((object) => object.baseline!);
    if (Math.max(...baselines) - Math.min(...baselines) > 0.5) {
      for (const object of objects) {
        findings.push(
          PresentationFindingSchema.parse({
            code: "alignment_mismatch",
            severity: "error",
            message: `Object does not share the declared ${group} baseline.`,
            slideId: snapshot.slideId,
            objectId: object.id,
          }),
        );
      }
    }
  }

  for (let firstIndex = 0; firstIndex < snapshot.objects.length; firstIndex++) {
    const first = snapshot.objects[firstIndex]!;
    if (first.kind === "footer-rule") continue;
    for (let secondIndex = firstIndex + 1; secondIndex < snapshot.objects.length; secondIndex++) {
      const second = snapshot.objects[secondIndex]!;
      if (
        second.kind === "footer-rule" ||
        !overlaps(first.frame, second.frame) ||
        first.intentionalOverlapWith.includes(second.id) ||
        second.intentionalOverlapWith.includes(first.id)
      ) {
        continue;
      }
      findings.push(
        PresentationFindingSchema.parse({
          code: "unintended_overlap",
          severity: "error",
          message: `Objects ${first.id} and ${second.id} overlap without a declared exception.`,
          slideId: snapshot.slideId,
          objectId: second.id,
        }),
      );
    }
  }
  return findings;
}
