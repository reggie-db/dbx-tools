/** Browser-safe configuration and URL builders for an external slides host. */
import { z } from "zod";

/** Native viewer request to expand its embedding host when iframe fullscreen is unavailable. */
export const SlidesFullscreenMessageSchema = z
  .strictObject({
    type: z.literal("dbx-slides:fullscreen").describe("Native viewer fullscreen request."),
  })
  .describe("Viewer-to-host fullscreen message, accepted only from the active iframe.");

/** Registered AppKit slides plugin name. */
export const SLIDES_PLUGIN_NAME = "slides";
/** Default API prefix mounted by the AppKit slides plugin. */
export const SLIDES_BASE_PATH = `/api/${SLIDES_PLUGIN_NAME}`;
/** AppKit routes that proxy the external host without rebuilding its APIs. */
export const SLIDES_ROUTES = {
  decks: "/decks",
  mcp: "/mcp",
  host: "/host",
} as const;
/** Same-origin mount for the managed service's complete iframe application. */
export const SLIDES_HOST_PATH = `${SLIDES_BASE_PATH}${SLIDES_ROUTES.host}`;
/** Native dbx-slides fallback for requests without a forwarded application identity. */
export const SLIDES_LOCAL_USER = "local-editor";
/** Native dbx-slides identity header, populated only by the managed AppKit boundary. */
export const SLIDES_USER_HEADER = "x-turboslide-user";
/** Stable HTTP and iframe paths owned by the external slides service. */
export const SLIDES_SERVICE_PATHS = {
  viewer: "/",
  editor: "/editor",
  decks: "/api/actions/deck.list",
  document: "/api/document",
  mcp: "/mcp",
} as const;

/** The deck-list fields the iframe selector consumes from the native HTTP action. */
export const SlidesDeckSchema = z
  .object({
    id: z.string().min(1).describe("Deck identifier accepted by the external host."),
    title: z.string().min(1).describe("Deck title shown in the selector."),
  })
  .strip()
  .describe("Deck summary returned by the external deck-list action.");
export type SlidesDeck = z.infer<typeof SlidesDeckSchema>;

/** Native deck-list response from the external slides host. */
export const SlidesDecksSchema = z
  .array(SlidesDeckSchema)
  .describe("Slides available to the current external-host identity.");

/** Browser configuration published by the AppKit slides plugin. */
export const SlidesClientConfigSchema = z
  .strictObject({
    serviceUrl: z
      .union([z.url(), z.string().regex(/^\/(?!\/)[A-Za-z0-9/_-]*\/$/)])
      .describe("External slides URL or same-origin managed iframe mount."),
    basePath: z.string().min(1).describe("Mounted AppKit proxy prefix."),
    defaultDeckId: z
      .string()
      .min(1)
      .optional()
      .describe("Slides selected when the host page does not specify one."),
  })
  .describe("Iframe and selector configuration for the external slides host.");
export type SlidesClientConfig = z.infer<typeof SlidesClientConfigSchema>;

/** Native external page selected for a deck iframe. */
export type SlidesFrameMode = "viewer" | "editor";

/** Build the same-origin AppKit endpoint that forwards the native deck-list action. */
export function slidesDeckListUrl(basePath: string = SLIDES_BASE_PATH): string {
  return `${basePath.replace(/\/+$/, "")}${SLIDES_ROUTES.decks}`;
}

/** Build the same-origin raw MCP passthrough endpoint. */
export function slidesMcpUrl(basePath: string = SLIDES_BASE_PATH): string {
  return `${basePath.replace(/\/+$/, "")}${SLIDES_ROUTES.mcp}`;
}

/** Build the native deck-list action URL while preserving configured identity query values. */
export function slidesServiceDeckListUrl(serviceUrl: string | URL, defaultDeckId?: string): URL {
  const url = slidesServiceUrl(serviceUrl, SLIDES_SERVICE_PATHS.decks);
  if (defaultDeckId) url.searchParams.set("deck", defaultDeckId);
  return url;
}

/** Build the native MCP URL while preserving configured identity query values. */
export function slidesServiceMcpUrl(serviceUrl: string | URL, defaultDeckId?: string): URL {
  const url = slidesServiceUrl(serviceUrl, SLIDES_SERVICE_PATHS.mcp);
  if (defaultDeckId) url.searchParams.set("deck", defaultDeckId);
  return url;
}

/** Preserve client-supplied MCP query values while keeping configured defaults. */
export function slidesMcpTargetUrl(target: string | URL, requestUrl?: string): URL {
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
export function slidesFrameUrl(
  serviceUrl: string | URL,
  id: string,
  mode: SlidesFrameMode,
): string {
  const url = slidesServiceUrl(serviceUrl, SLIDES_SERVICE_PATHS[mode]);
  url.searchParams.set("deck", id);
  url.searchParams.set("slide", "1");
  if (mode === "viewer") url.hash = "1";
  return typeof serviceUrl === "string" && serviceUrl.startsWith("/")
    ? `${url.pathname}${url.search}${url.hash}`
    : url.toString();
}

function slidesServiceUrl(serviceUrl: string | URL, path: string): URL {
  const url = new URL(serviceUrl, "http://slides.local");
  url.pathname = `${url.pathname.replace(/\/+$/, "")}${path}`;
  url.hash = "";
  return url;
}

/** Build one native action URL without allowing a caller-selected host or path. */
export function slidesServiceActionUrl(
  serviceUrl: string | URL,
  action: string,
  deckId?: string,
): URL {
  if (!/^[a-zA-Z][a-zA-Z0-9]*\.[a-zA-Z][a-zA-Z0-9]*$/.test(action)) {
    throw new Error("Invalid native slides action.");
  }
  const url = slidesServiceUrl(serviceUrl, `/api/actions/${action}`);
  if (deckId) url.searchParams.set("deck", deckId);
  return url;
}

/** Build the native editor document endpoint for a user-owned deck. */
export function slidesServiceDocumentUrl(serviceUrl: string | URL, deckId?: string): URL {
  const url = slidesServiceUrl(serviceUrl, SLIDES_SERVICE_PATHS.document);
  if (deckId) url.searchParams.set("deck", deckId);
  return url;
}
