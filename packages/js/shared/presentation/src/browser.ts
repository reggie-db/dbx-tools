/** Browser-safe configuration, catalog contracts, and routes for the presentation plugin. */
import { z } from "zod";
import { PresentationArtifactManifestSchema, PresentationReferenceSchema } from "./contracts.ts";
import { PresentationOpenSchema } from "./operations.ts";

/** Registered AppKit presentation plugin name. */
export const PRESENTATION_PLUGIN_NAME = "presentation";
/** Default API prefix mounted by the native AppKit plugin. */
export const PRESENTATION_BASE_PATH = `/api/${PRESENTATION_PLUGIN_NAME}`;
/** Default application page containing the saved-presentation viewer. */
export const PRESENTATION_PAGE_PATH = "/presentations";
/** Mount-relative routes shared by the plugin and its browser client. */
export const PRESENTATION_ROUTES = {
  saved: "/saved",
  file: "/saved/:id/:format",
} as const;

export const SavedPresentationSchema = PresentationReferenceSchema.extend({
  title: z.string().describe("Saved presentation title."),
  slides: z.number().int().nonnegative().describe("Number of saved slides."),
  updatedAt: z.string().describe("Last saved timestamp reported by the native engine."),
})
  .strip()
  .describe("Saved presentation available to the authorized caller.");
export type SavedPresentation = z.infer<typeof SavedPresentationSchema>;

export const SavedPresentationsSchema = z
  .array(SavedPresentationSchema)
  .describe("Saved presentations available for viewing and export.");

export const PresentationFileFormatSchema = PresentationArtifactManifestSchema.shape.format
  .extract(["html", "pdf"])
  .describe("Presentation viewer or PDF download.");
export type PresentationFileFormat = z.infer<typeof PresentationFileFormatSchema>;

export const PresentationClientConfigSchema = z
  .strictObject({
    basePath: z.string().trim().min(1).describe("Mounted presentation API prefix."),
    defaultPresentationId: PresentationReferenceSchema.shape.id
      .optional()
      .describe("Presentation selected when the host page does not specify one."),
  })
  .describe("Browser configuration published by the presentation plugin.");
export type PresentationClientConfig = z.infer<typeof PresentationClientConfigSchema>;

/** Build the saved presentation catalog endpoint. */
export function presentationListUrl(basePath: string = PRESENTATION_BASE_PATH): string {
  return `${basePath.replace(/\/+$/, "")}${PRESENTATION_ROUTES.saved}`;
}

/** Resolve a saved presentation to its current viewer or export, never a fixed fixture. */
export function presentationFileUrl(
  id: string,
  format: PresentationFileFormat,
  basePath: string = PRESENTATION_BASE_PATH,
  revision?: number,
): string {
  const route = PRESENTATION_ROUTES.file
    .replace(":id", encodeURIComponent(id))
    .replace(":format", format);
  const path = `${basePath.replace(/\/+$/, "")}${route}`;
  return revision === undefined ? path : `${path}?revision=${revision}`;
}

/** Build an in-app link to the host page for one saved presentation. */
export function presentationPageUrl(
  id: string,
  mode: z.input<typeof PresentationOpenSchema>["mode"] = "edit",
  pagePath: string = PRESENTATION_PAGE_PATH,
): string {
  if (!/^\/(?!\/)/.test(pagePath)) throw new Error("Presentation page path must be in-app.");
  const query = new URLSearchParams({ id, mode });
  return `${pagePath}?${query}`;
}
