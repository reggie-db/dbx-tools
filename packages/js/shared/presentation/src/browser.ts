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

/** Native dbx-slides embed protocol version supported by this plugin. */
export const PRESENTATION_NATIVE_PROTOCOL_VERSION = 1;
/** Header required by dbx-slides for native mutation and deletion requests. */
export const PRESENTATION_NATIVE_REQUEST_HEADER = "x-dbx-slides-embed";
/** Native route fragments relative to the configured dbx-slides server URL. */
export const PRESENTATION_NATIVE_ROUTES = {
  health: "health",
  listing: "api/decks",
  tools: "api/mcp/tools",
  decks: "decks/",
  state: "state",
  actions: "actions/",
  events: "events",
  mcp: "mcp",
  html: "export/html",
  pdf: "export/pdf",
} as const;

export const PresentationNativeHealthSchema = z
  .object({
    name: z.literal("dbx-slides-editor").describe("Native editor server name."),
    protocolVersion: z
      .literal(PRESENTATION_NATIVE_PROTOCOL_VERSION)
      .describe("Native embed protocol version."),
    identityMode: z.literal("proxy").describe("Trusted forwarded-identity mode."),
  })
  .strip()
  .describe("Healthy dbx-slides editor server compatible with the presentation plugin.");

export const PresentationNativeDeckUrlsSchema = z
  .object({
    edit: z.string().min(1).describe("Native edit page path."),
    view: z.string().min(1).describe("Native read-only page path."),
    present: z.string().min(1).describe("Native presentation page path."),
    mcp: z.string().min(1).describe("Native Streamable HTTP MCP path."),
    html: z.string().min(1).describe("Native HTML export path."),
    pdf: z.string().min(1).describe("Native PDF export path."),
  })
  .strip()
  .describe("Native routes for one authorized deck.");

export const PresentationNativeDeckSchema = SavedPresentationSchema.extend({
  urls: PresentationNativeDeckUrlsSchema,
})
  .strip()
  .describe("Native dbx-slides deck available to the authenticated caller.");
export type PresentationNativeDeck = z.infer<typeof PresentationNativeDeckSchema>;

export const PresentationNativeCatalogSchema = z
  .object({
    protocolVersion: z
      .literal(PRESENTATION_NATIVE_PROTOCOL_VERSION)
      .describe("Native embed protocol version."),
    decks: z
      .array(PresentationNativeDeckSchema)
      .describe("Decks available to the authenticated caller."),
  })
  .strip()
  .describe("Authenticated native presentation catalog.");

export const PresentationNativeToolSchema = z
  .object({
    name: z.string().min(1).describe("Native MCP tool name."),
    title: z.string().min(1).optional().describe("Native MCP tool title."),
    description: z.string().optional().describe("Native MCP tool description."),
    inputSchema: z.unknown().describe("Exact native MCP input JSON Schema."),
    outputSchema: z.unknown().optional().describe("Exact native MCP output JSON Schema."),
    annotations: z
      .record(z.string(), z.unknown())
      .optional()
      .describe("Native MCP tool annotations."),
    _meta: z.record(z.string(), z.unknown()).optional().describe("Native MCP tool metadata."),
  })
  .strip()
  .describe("Serializable native MCP tool definition.");

export const PresentationNativeToolsSchema = z
  .object({
    protocolVersion: z
      .literal(PRESENTATION_NATIVE_PROTOCOL_VERSION)
      .describe("Native embed protocol version."),
    tools: z.array(PresentationNativeToolSchema).describe("Exact native MCP tool definitions."),
  })
  .strip()
  .describe("Identity-independent native MCP tool catalog.");

/** Build a native deck route relative to the configured dbx-slides server URL. */
export function presentationNativeDeckPath(id: string): string {
  const parsed = PresentationReferenceSchema.shape.id.parse(id);
  return `${PRESENTATION_NATIVE_ROUTES.decks}${encodeURIComponent(parsed)}/`;
}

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
