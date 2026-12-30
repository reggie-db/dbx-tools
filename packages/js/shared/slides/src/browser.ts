/** Browser-safe configuration and URL builders for an external slides host. */
import type {
  SlidesThemeMessage,
  SlidesNotificationModeMessage,
  SlidesNotificationResponse,
} from "@dbx-tools/slides/embed";
import { z } from "zod";

/** Native viewer request to expand its embedding host when iframe fullscreen is unavailable. */
export const SlidesFullscreenMessageSchema = z
  .strictObject({
    type: z.literal("dbx-slides:fullscreen").describe("Native viewer fullscreen request."),
  })
  .describe("Viewer-to-host fullscreen message, accepted only from the active iframe.");

/** Presentation chrome control not included in the native embed schema exports. */
export const SlidesPresentMessageSchema = z
  .strictObject({
    type: z.literal("dbx-slides:present"),
    on: z.boolean().describe("Hide the viewer chrome while the page fills the screen."),
  })
  .describe("Host-to-viewer presentation control, accepted only from the same origin.");

/** Host messages derive appearance and notification contracts from the native owner. */
export type SlidesHostMessage =
  | SlidesThemeMessage
  | SlidesNotificationModeMessage
  | SlidesNotificationResponse
  | z.infer<typeof SlidesPresentMessageSchema>;

/** Registered AppKit slides plugin name. */
export const SLIDES_PLUGIN_NAME = "slides";
/** Default API prefix mounted by the AppKit slides plugin. */
export const SLIDES_BASE_PATH = `/api/${SLIDES_PLUGIN_NAME}`;
/** AppKit routes that proxy the external host without rebuilding its APIs. */
export const SLIDES_ROUTES = {
  actions: "/actions",
  covers: "/covers",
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
  document: "/api/document",
  actions: "/api/actions",
  mcp: "/mcp",
} as const;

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
    fileActions: z
      .enum(["native", "host"])
      .default("native")
      .describe(
        "Who lists, names, creates, and deletes decks: the embedded editor (`native`) or the embedding page through `SlidesDeckPicker` (`host`).",
      ),
    covers: z
      .boolean()
      .default(false)
      .describe("Whether the plugin serves first-slide images for the deck picker."),
  })
  .describe("Iframe and selector configuration for the external slides host.");
export type SlidesClientConfig = z.infer<typeof SlidesClientConfigSchema>;

/** Native external page selected for a deck iframe. */
export type SlidesFrameMode = "viewer" | "editor";

/** Build the same-origin raw MCP passthrough endpoint. */
export function slidesMcpUrl(basePath: string = SLIDES_BASE_PATH): string {
  return `${basePath.replace(/\/+$/, "")}${SLIDES_ROUTES.mcp}`;
}

/** Same-origin image of a deck's first slide. Answers 204 when the deck has no cover to show. */
export function slidesCoverUrl(basePath: string, deckId: string): string {
  return `${basePath.replace(/\/+$/, "")}${SLIDES_ROUTES.covers}?deck=${encodeURIComponent(deckId)}`;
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

/** Same-origin link to a deck. Without a host page that handles it, it opens the viewer. */
export function slidesDeckLink(id: string): string {
  return `${SLIDES_HOST_PATH}/?deck=${encodeURIComponent(id)}`;
}

/** Deck a {@link slidesDeckLink} on `origin` names, also when a proxy adds a path prefix. */
export function slidesDeckIdFromLink(url: URL, origin: string): string | undefined {
  if (url.origin !== origin || !url.pathname.endsWith(`${SLIDES_HOST_PATH}/`)) return undefined;
  return url.searchParams.get("deck") || undefined;
}

/** Resolve a native service path against the configured service URL. */
export function slidesServiceUrl(serviceUrl: string | URL, path: string): URL {
  const url = new URL(serviceUrl, "http://slides.local");
  url.pathname = `${url.pathname.replace(/\/+$/, "")}${path}`;
  url.hash = "";
  return url;
}
