/** Versioned presentation composition definitions built on the native engine layout schema. */
import { SLOT_NAMES, layoutSchema, type Layout } from "@dbx-tools/presentation-engine-schema/deck";
import { slugSchema } from "@dbx-tools/presentation-engine-schema/ids";
import { z } from "zod";

/** Canvas-relative rectangle used by layout constraints and renderer measurements. */
export const PresentationFrameSchema = z
  .strictObject({
    x: z.number().nonnegative().describe("Left edge in native sheet pixels."),
    y: z.number().nonnegative().describe("Top edge in native sheet pixels."),
    width: z.number().positive().describe("Width in native sheet pixels."),
    height: z.number().positive().describe("Height in native sheet pixels."),
  })
  .describe("Presentation layout frame.");
export type PresentationFrame = z.infer<typeof PresentationFrameSchema>;

export const PresentationNativeElementSchema = z
  .enum(["text", "shape", "image", "table", "chart", "diagram"])
  .describe("Supported editable native element category.");

export const PresentationComponentKindSchema = z
  .enum([
    "editorial-title",
    "accent-panel",
    "metric-grid",
    "architecture-flow",
    "comparison",
    "timeline",
    "closing",
  ])
  .describe("Reusable presentation composition kind.");

const PresentationSlotDefinitionSchema = z
  .strictObject({
    name: z.enum(SLOT_NAMES).describe("Native engine slot filled by the component."),
    purpose: z.string().min(1).describe("Content purpose for agents and editor insertion."),
    minItems: z.number().int().nonnegative().default(0).describe("Minimum slot item count."),
    maxItems: z.number().int().positive().describe("Maximum slot item count."),
    elements: z
      .array(PresentationNativeElementSchema)
      .min(1)
      .describe("Native editable element categories accepted by the slot."),
  })
  .refine((slot) => slot.minItems <= slot.maxItems, {
    message: "Slot minimum cannot exceed its maximum.",
  })
  .describe("Native layout slot and content constraints.");

/** One brand-independent native layout/component definition. */
export const PresentationComponentDefinitionSchema: z.ZodType<{
  id: string;
  kind: z.infer<typeof PresentationComponentKindSchema>;
  title: string;
  description: string;
  layout: Layout;
  slots: z.infer<typeof PresentationSlotDefinitionSchema>[];
  canvas: { width: number; height: number };
  logoFrame?: PresentationFrame;
  footerRuleY?: number;
  alignmentGroups?: Record<string, string[]>;
  intentionalOverlaps?: { first: string; second: string }[];
}> = z
  .strictObject({
    id: slugSchema.describe("Stable component identifier."),
    kind: PresentationComponentKindSchema,
    title: z.string().min(1).describe("Editor and agent display title."),
    description: z.string().min(1).describe("When to use this composition."),
    layout: layoutSchema.describe("Native engine layout retained by inserted slides."),
    slots: z.array(PresentationSlotDefinitionSchema).min(1),
    canvas: z
      .strictObject({
        width: z.number().positive(),
        height: z.number().positive(),
      })
      .describe("Native sheet dimensions used by constraints."),
    logoFrame: PresentationFrameSchema.optional().describe("Reserved identity artwork frame."),
    footerRuleY: z.number().nonnegative().optional().describe("Reserved footer rule position."),
    alignmentGroups: z
      .record(z.string().min(1), z.array(z.string().min(1)).min(2))
      .optional()
      .describe("Object ids expected to share a baseline."),
    intentionalOverlaps: z
      .array(
        z.strictObject({
          first: z.string().min(1),
          second: z.string().min(1),
        }),
      )
      .optional()
      .describe("Declared overlap pairs that quality validation permits."),
  })
  .describe("Brand-independent native presentation component definition.");
export type PresentationComponentDefinition = z.infer<typeof PresentationComponentDefinitionSchema>;

/** Versioned layout pack discovered identically by agents and browser editors. */
export const PresentationLayoutPackSchema = z
  .strictObject({
    version: z.literal(1).describe("Layout pack contract version."),
    id: slugSchema.describe("Stable layout pack identifier."),
    title: z.string().min(1).describe("Layout pack display title."),
    components: z
      .array(PresentationComponentDefinitionSchema)
      .min(1)
      .superRefine((components, context) => {
        const ids = new Set<string>();
        components.forEach((component, index) => {
          if (ids.has(component.id)) {
            context.addIssue({
              code: "custom",
              path: [index, "id"],
              message: `Duplicate component id ${component.id}.`,
            });
          }
          ids.add(component.id);
        });
      })
      .describe("Reusable native component definitions."),
  })
  .describe("Versioned presentation layout and component pack.");
export type PresentationLayoutPack = z.infer<typeof PresentationLayoutPackSchema>;

const canvas = { width: 1280, height: 720 } as const;
const footer = { x: 72, y: 646, width: 1136, height: 34 } as const;

/** Initial generic editorial pack; it contains no company colors, logos, or artwork. */
export const DEFAULT_PRESENTATION_LAYOUT_PACK: PresentationLayoutPack =
  PresentationLayoutPackSchema.parse({
    version: 1,
    id: "editorial-native",
    title: "Editorial native",
    components: [
      {
        id: "editorial-title",
        kind: "editorial-title",
        title: "Editorial title",
        description: "Strong opening or section statement with restrained supporting copy.",
        layout: { type: "center" },
        slots: [
          {
            name: "main",
            purpose: "Title, subtitle, and optional identity mark",
            minItems: 1,
            maxItems: 3,
            elements: ["text", "image"],
          },
        ],
        canvas,
        logoFrame: { x: 72, y: 60, width: 220, height: 64 },
        footerRuleY: footer.y,
      },
      {
        id: "accent-panel",
        kind: "accent-panel",
        title: "Accent panel",
        description: "Intentional bold panel paired with explanatory content.",
        layout: { type: "cols", ratio: "5/7", gap: 56, align: "center" },
        slots: [
          {
            name: "left",
            purpose: "Accent statement or metric",
            minItems: 1,
            maxItems: 3,
            elements: ["text", "shape"],
          },
          {
            name: "right",
            purpose: "Supporting explanation or evidence",
            minItems: 1,
            maxItems: 5,
            elements: ["text", "image", "chart", "diagram"],
          },
        ],
        canvas,
        footerRuleY: footer.y,
      },
      {
        id: "metric-grid",
        kind: "metric-grid",
        title: "Metric grid",
        description: "Aligned native metric cards with shared baselines.",
        layout: { type: "stack", gap: 32 },
        slots: [
          {
            name: "main",
            purpose: "Heading and two to four editable metric cards",
            minItems: 3,
            maxItems: 5,
            elements: ["text", "shape"],
          },
        ],
        canvas,
        footerRuleY: footer.y,
        alignmentGroups: { "metric-values": ["metric-1", "metric-2", "metric-3"] },
      },
      {
        id: "architecture-flow",
        kind: "architecture-flow",
        title: "Architecture flow",
        description: "Editable system flow with a heading and diagram body.",
        layout: { type: "split", gap: 40, head: "single", body: { align: "center" } },
        slots: [
          {
            name: "head",
            purpose: "Architecture title and scope",
            minItems: 1,
            maxItems: 2,
            elements: ["text"],
          },
          {
            name: "body",
            purpose: "Native flow diagram and annotations",
            minItems: 1,
            maxItems: 4,
            elements: ["diagram", "shape", "text"],
          },
        ],
        canvas,
        footerRuleY: footer.y,
      },
      {
        id: "comparison",
        kind: "comparison",
        title: "Comparison",
        description: "Balanced side-by-side alternatives or before-and-after content.",
        layout: { type: "cols", ratio: "1/1", gap: 48, align: "start" },
        slots: [
          {
            name: "left",
            purpose: "First alternative",
            minItems: 1,
            maxItems: 5,
            elements: ["text", "shape", "image", "table", "chart"],
          },
          {
            name: "right",
            purpose: "Second alternative",
            minItems: 1,
            maxItems: 5,
            elements: ["text", "shape", "image", "table", "chart"],
          },
        ],
        canvas,
        footerRuleY: footer.y,
      },
      {
        id: "timeline",
        kind: "timeline",
        title: "Timeline",
        description: "Ordered milestones with editable labels and connectors.",
        layout: { type: "stack", gap: 26 },
        slots: [
          {
            name: "main",
            purpose: "Timeline heading, milestones, and native connector shapes",
            minItems: 3,
            maxItems: 8,
            elements: ["text", "shape", "diagram"],
          },
        ],
        canvas,
        footerRuleY: footer.y,
      },
      {
        id: "closing",
        kind: "closing",
        title: "Closing",
        description: "Concise final statement, next step, and authentic identity artwork.",
        layout: { type: "center" },
        slots: [
          {
            name: "main",
            purpose: "Closing statement and next action",
            minItems: 1,
            maxItems: 3,
            elements: ["text", "image"],
          },
        ],
        canvas,
        logoFrame: { x: 72, y: 550, width: 250, height: 72 },
        footerRuleY: footer.y,
      },
    ],
  });

/** Shared discovery surface used by agents and browser editors. */
export function listPresentationComponents(
  pack: PresentationLayoutPack = DEFAULT_PRESENTATION_LAYOUT_PACK,
): readonly PresentationComponentDefinition[] {
  return pack.components;
}
