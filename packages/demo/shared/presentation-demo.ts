/** Browser-safe contracts and the seeded dbx.tools presentation for the demo. */

import {
  PresentationDocumentSchema,
  type PresentationDocument,
} from "@dbx-tools/shared-presentation";
import { z } from "zod";

/** Registered AppKit plugin name for the presentation demo. */
export const PRESENTATION_DEMO_PLUGIN_NAME = "presentation";

/** Default AppKit mount for presentation document reads. */
export const PRESENTATION_DEMO_BASE_PATH = "/api/presentation";

/** Host page containing the embedded presentation editor. */
export const PRESENTATION_PAGE_PATH = "/presentations";

/** Seeded presentation identifier available to every authorized demo caller. */
export const DBX_TOOLS_PRESENTATION_ID = "northstar-dbx-tools-brand";

/** Self-contained iframe sidecar generated from the authored scratch deck. */
export const DBX_TOOLS_PRESENTATION_HTML_URL =
  "/presentations/northstar-dbx-tools-brand.html";

/** Verified PDF generated from the same authored scratch deck revision. */
export const DBX_TOOLS_PRESENTATION_PDF_URL =
  "/presentations/northstar-dbx-tools-brand.pdf";

/** Browser configuration published by the presentation demo plugin. */
export const PresentationDemoClientConfigSchema = z
  .strictObject({
    basePath: z.string().trim().min(1).describe("Mounted presentation demo API prefix."),
  })
  .describe("Browser configuration published by the presentation demo plugin.");
export type PresentationDemoClientConfig = z.infer<typeof PresentationDemoClientConfigSchema>;

/** Build the authorized document endpoint for one opaque presentation id. */
export function presentationDocumentUrl(
  id: string,
  basePath: string = PRESENTATION_DEMO_BASE_PATH,
): string {
  return `${basePath.replace(/\/+$/, "")}/presentations/${encodeURIComponent(id)}`;
}

/** Build the in-app editor link returned by the presentation MCP tool. */
export function presentationPageUrl(
  id: string,
  mode: "edit" | "present" = "edit",
): string {
  const query = new URLSearchParams({ id, mode });
  return `${PRESENTATION_PAGE_PATH}?${query}`;
}

const slideIds = [
  "title",
  "retail-moment",
  "pilot-summary",
  "priorities",
  "data-foundation",
  "medallion-model",
  "architecture",
  "lakehouse-blueprint",
  "governance-section",
  "use-case-sequence",
  "use-cases",
  "pilot-in-numbers",
  "store-performance",
  "pilot-scorecard",
  "reporting-effort",
  "success-criteria",
  "roadmap",
  "delivery-plan",
  "adoption-journey",
  "ownership",
  "pilot-decision",
  "next-steps",
  "operating-principle",
  "close",
] as const;

/** Durable reference document corresponding to the authored sidecar deck. */
export const DBX_TOOLS_PRESENTATION: PresentationDocument = PresentationDocumentSchema.parse({
  deck: {
    schemaVersion: 1,
    id: DBX_TOOLS_PRESENTATION_ID,
    title: "Northstar Retail: data and AI with Databricks - dbx tools",
    theme: "simple",
    sections: [{ id: "deck", name: "Deck", slideIds }],
    assets: {},
    revision: 0,
    createdAt: "2026-12-07T00:00:00.000Z",
    updatedAt: "2026-12-07T00:00:00.000Z",
  },
  slides: Object.fromEntries(
    slideIds.map((id) => [
      id,
      {
        schemaVersion: 1,
        id,
        kind: "content",
        layout: { type: "stack" },
        slots: {},
      },
    ]),
  ),
});
