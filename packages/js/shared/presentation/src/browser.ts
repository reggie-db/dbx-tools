/** Browser-safe configuration and URL builders for an external presentation host. */
import { z } from "zod";

/** Registered AppKit presentation plugin name. */
export const PRESENTATION_PLUGIN_NAME = "presentation";
/** Default API prefix mounted by the AppKit presentation plugin. */
export const PRESENTATION_BASE_PATH = `/api/${PRESENTATION_PLUGIN_NAME}`;
/** AppKit routes that proxy the external host without rebuilding its APIs. */
export const PRESENTATION_ROUTES = {
  decks: "/decks",
  mcp: "/mcp",
} as const;
/** Stable HTTP and iframe paths owned by the external presentation service. */
export const PRESENTATION_SERVICE_PATHS = {
  viewer: "/",
  editor: "/editor",
  decks: "/api/actions/deck.list",
  mcp: "/mcp",
} as const;

/** The deck-list fields the iframe selector consumes from the native HTTP action. */
export const PresentationDeckSchema = z
  .object({
    id: z.string().min(1).describe("Presentation identifier accepted by the external host."),
    title: z.string().min(1).describe("Presentation title shown in the selector."),
  })
  .strip()
  .describe("Presentation summary returned by the external deck-list action.");
export type PresentationDeck = z.infer<typeof PresentationDeckSchema>;

/** Native deck-list response from the external presentation host. */
export const PresentationDecksSchema = z
  .array(PresentationDeckSchema)
  .describe("Presentations available to the current external-host identity.");

/** Browser configuration published by the AppKit presentation plugin. */
export const PresentationClientConfigSchema = z
  .strictObject({
    serviceUrl: z.url().describe("External presentation service URL used by iframe pages."),
    basePath: z.string().min(1).describe("Mounted AppKit proxy prefix."),
    defaultPresentationId: z
      .string()
      .min(1)
      .optional()
      .describe("Presentation selected when the host page does not specify one."),
  })
  .describe("Iframe and selector configuration for the external presentation host.");
export type PresentationClientConfig = z.infer<typeof PresentationClientConfigSchema>;

/** Native external page selected for a presentation iframe. */
export type PresentationFrameMode = "viewer" | "editor";

/** Build the same-origin AppKit endpoint that forwards the native deck-list action. */
export function presentationDeckListUrl(basePath: string = PRESENTATION_BASE_PATH): string {
  return `${basePath.replace(/\/+$/, "")}${PRESENTATION_ROUTES.decks}`;
}

/** Build the same-origin raw MCP passthrough endpoint. */
export function presentationMcpUrl(basePath: string = PRESENTATION_BASE_PATH): string {
  return `${basePath.replace(/\/+$/, "")}${PRESENTATION_ROUTES.mcp}`;
}

/** Build the native deck-list action URL while preserving configured identity query values. */
export function presentationServiceDeckListUrl(
  serviceUrl: string | URL,
  defaultPresentationId?: string,
): URL {
  const url = presentationServiceUrl(serviceUrl, PRESENTATION_SERVICE_PATHS.decks);
  if (defaultPresentationId) url.searchParams.set("deck", defaultPresentationId);
  return url;
}

/** Build the native MCP URL while preserving configured identity query values. */
export function presentationServiceMcpUrl(
  serviceUrl: string | URL,
  defaultPresentationId?: string,
): URL {
  const url = presentationServiceUrl(serviceUrl, PRESENTATION_SERVICE_PATHS.mcp);
  if (defaultPresentationId) url.searchParams.set("deck", defaultPresentationId);
  return url;
}

/** Preserve client-supplied MCP query values while keeping configured defaults. */
export function presentationMcpTargetUrl(target: string | URL, requestUrl?: string): URL {
  const url = new URL(target);
  if (!requestUrl) return url;
  const request = new URL(requestUrl, "http://appkit.local");
  const entries: Array<readonly [string, string]> = [];
  request.searchParams.forEach((value, key) => entries.push([key, value]));
  for (const key of new Set(entries.map(([key]) => key))) url.searchParams.delete(key);
  for (const [key, value] of entries) url.searchParams.append(key, value);
  return url;
}

/** Build an external viewer or editor iframe URL for one selected deck. */
export function presentationFrameUrl(
  serviceUrl: string | URL,
  id: string,
  mode: PresentationFrameMode,
): string {
  const url = presentationServiceUrl(serviceUrl, PRESENTATION_SERVICE_PATHS[mode]);
  url.searchParams.set("deck", id);
  url.searchParams.set("slide", "1");
  if (mode === "viewer") url.hash = "1";
  return url.toString();
}

function presentationServiceUrl(serviceUrl: string | URL, path: string): URL {
  const url = new URL(serviceUrl);
  url.pathname = path;
  url.hash = "";
  return url;
}
