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
export const DBX_TOOLS_PRESENTATION_ID = "dbx-tools";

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

/** Native editable deck used to prove chat-to-editor reopening. */
export const DBX_TOOLS_PRESENTATION: PresentationDocument = PresentationDocumentSchema.parse({
  deck: {
    schemaVersion: 1,
    id: DBX_TOOLS_PRESENTATION_ID,
    title: "dbx.tools presentation",
    theme: "simple",
    sections: [
      {
        id: "overview",
        name: "Overview",
        slideIds: ["title", "packages", "agents", "delivery"],
      },
    ],
    assets: {},
    revision: 0,
    createdAt: "2026-12-07T00:00:00.000Z",
    updatedAt: "2026-12-07T00:00:00.000Z",
  },
  slides: {
    title: {
      schemaVersion: 1,
      id: "title",
      kind: "content",
      layout: { type: "stack" },
      slots: {},
      notes: "dbx.tools gives Databricks Apps one composable TypeScript foundation.",
    },
    packages: {
      schemaVersion: 1,
      id: "packages",
      kind: "content",
      layout: { type: "stack" },
      slots: {},
      notes: "Shared contracts, Node capabilities, AppKit plugins, and React UI stay separated.",
    },
    agents: {
      schemaVersion: 1,
      id: "agents",
      kind: "content",
      layout: { type: "stack" },
      slots: {},
      notes: "Mastra agents reuse governed tools, MCP servers, memory, Genie, and approvals.",
    },
    delivery: {
      schemaVersion: 1,
      id: "delivery",
      kind: "content",
      layout: { type: "stack" },
      slots: {},
      notes: "Projen owns repeatable builds, deployment staging, validation, and releases.",
    },
  },
});
