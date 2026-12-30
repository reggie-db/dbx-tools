/**
 * Deterministic brand-asset discovery from an official page.
 *
 * @module
 */

import { isRecord } from "@dbx-tools/shared-core";
import type { BrandAssetSet } from "@dbx-tools/shared-core";
import { load } from "cheerio";

/** Asset references extracted from one official HTML page. */
export interface DiscoveredBrandAssets {
  /** Theme-aware icon reference. */
  icon: BrandAssetSet;
  /** Theme-aware logo reference. */
  logo: BrandAssetSet;
  /** Browser favicon reference. */
  favicon: string;
}

/** Visual references extracted from an official mobile-store page. */
export interface DiscoveredMobileAppVisuals {
  /** Store listing application name. */
  appName: string;
  /** Most likely app icon URL, when the listing exposes one. */
  iconUrl?: string;
  /** App icon and screenshot URLs in page order. */
  imageUrls: string[];
}

/** Normalize a page-relative asset reference to a public HTTPS URL. */
function assetUrl(value: string | undefined, baseUrl: string): string | undefined {
  if (!value?.trim()) return undefined;
  try {
    const resolved = new URL(value.trim(), baseUrl);
    return resolved.protocol === "https:" ? resolved.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Add a normalized URL to a candidate list once. */
function appendCandidate(candidates: string[], value: string | undefined, baseUrl: string): void {
  const resolved = assetUrl(value, baseUrl);
  if (resolved && !candidates.includes(resolved)) candidates.push(resolved);
}

function normalizedAssetHost(value: string): string {
  return new URL(value).hostname.toLowerCase().replace(/^www\./, "");
}

/** Return whether an asset belongs to the official site's host family. */
export function isFirstPartyAsset(value: string, pageUrl: string): boolean {
  const assetHost = normalizedAssetHost(value);
  const pageHost = normalizedAssetHost(pageUrl);
  return (
    assetHost === pageHost ||
    assetHost.endsWith(`.${pageHost}`) ||
    pageHost.endsWith(`.${assetHost}`)
  );
}

/** Add only assets owned by the official site, excluding edge-provider pages. */
function appendFirstPartyCandidate(
  candidates: string[],
  value: string | undefined,
  pageUrl: string,
): void {
  const resolved = assetUrl(value, pageUrl);
  if (resolved && isFirstPartyAsset(resolved, pageUrl) && !candidates.includes(resolved)) {
    candidates.push(resolved);
  }
}

function declaredIconResolution(
  href: string | undefined,
  rel: string,
  sizes: string | undefined,
  type: string | undefined,
): number {
  if (type?.toLowerCase() === "image/svg+xml" || href?.toLowerCase().includes(".svg")) {
    return Number.MAX_SAFE_INTEGER;
  }
  if (sizes?.toLowerCase().split(/\s+/).includes("any")) return Number.MAX_SAFE_INTEGER;
  const areas = [...(sizes ?? "").matchAll(/(\d+)x(\d+)/giu)].map(
    ([, width, height]) => Number(width) * Number(height),
  );
  if (areas.length > 0) return Math.max(...areas);
  if (rel.split(/\s+/).includes("apple-touch-icon")) return 180 * 180;
  return href?.toLowerCase().includes(".ico") ? 32 * 32 : 0;
}

function srcsetCandidates(value: string | undefined): { url: string; score: number }[] {
  if (!value) return [];
  return value
    .split(",")
    .map((candidate) => {
      const [url, descriptor] = candidate.trim().split(/\s+/, 2);
      const width = descriptor?.match(/^(\d+)w$/u)?.[1];
      const density = descriptor?.match(/^(\d+(?:\.\d+)?)x$/u)?.[1];
      return {
        url: url ?? "",
        score: width ? Number(width) : density ? Number(density) * 1_000 : 0,
      };
    })
    .filter(({ url }) => url.length > 0)
    .sort((left, right) => right.score - left.score);
}

function isPlaceholderAsset(value: string): boolean {
  try {
    return /(?:^|\/)1x1\.gif$/iu.test(new URL(value, "https://placeholder.invalid").pathname);
  } catch {
    return false;
  }
}

function appendResponsiveCandidates(
  candidates: string[],
  source: string | undefined,
  srcset: string | undefined,
  baseUrl: string,
): void {
  for (const candidate of [...srcsetCandidates(srcset).map(({ url }) => url), source]) {
    if (!candidate || isPlaceholderAsset(candidate)) continue;
    appendCandidate(candidates, candidate, baseUrl);
  }
}

function appendAppleStoreVisuals(
  $: ReturnType<typeof load>,
  pageUrl: string,
  iconImages: string[],
  screenshotImages: string[],
): void {
  const iconPicture = $("picture")
    .filter((_index, picture) => {
      const container = $(picture).closest(".artwork-component");
      const descriptor = [
        container.attr("class"),
        $(picture).find("img").first().attr("width"),
        $(picture).find("img").first().attr("height"),
        $(picture).find("source[srcset]").first().attr("srcset"),
      ]
        .filter(Boolean)
        .join(" ");
      return (
        /artwork-component--orientation-square/i.test(descriptor) ||
        /\b\d+x\d+Icon(?:\.|-)/i.test(descriptor)
      );
    })
    .first();
  iconPicture.find("source[srcset]").each((_index, source) => {
    appendResponsiveCandidates(iconImages, undefined, $(source).attr("srcset"), pageUrl);
  });

  $(
    ".artwork-component--orientation-portrait picture, .artwork-component--orientation-landscape picture",
  )
    .slice(0, 4)
    .each((_index, picture) => {
      $(picture)
        .find("source[srcset]")
        .each((_sourceIndex, source) => {
          appendResponsiveCandidates(
            screenshotImages,
            undefined,
            $(source).attr("srcset"),
            pageUrl,
          );
        });
    });
}

function appendGooglePlayVisuals(
  $: ReturnType<typeof load>,
  pageUrl: string,
  iconImages: string[],
  screenshotImages: string[],
): void {
  const icon = $('img[alt="Icon image"][itemprop="image"]').first();
  appendResponsiveCandidates(
    iconImages,
    icon.attr("src") ?? icon.attr("data-src"),
    icon.attr("srcset") ?? icon.attr("data-srcset"),
    pageUrl,
  );
  $('img[alt^="Screenshot "][itemprop="image"]')
    .slice(0, 4)
    .each((_index, screenshot) => {
      appendResponsiveCandidates(
        screenshotImages,
        $(screenshot).attr("src") ?? $(screenshot).attr("data-src"),
        $(screenshot).attr("srcset") ?? $(screenshot).attr("data-srcset"),
        pageUrl,
      );
    });
}

function appendGenericMobileVisuals(
  $: ReturnType<typeof load>,
  pageUrl: string,
  iconImages: string[],
  screenshotImages: string[],
): void {
  $("img").each((_index, element) => {
    const descriptor = [$(element).attr("alt"), $(element).attr("aria-label")]
      .filter(Boolean)
      .join(" ");
    const target = /\b(?:phone|screen|screenshot|tablet)\b/i.test(descriptor)
      ? screenshotImages
      : /\b(?:app icon|application icon)\b/i.test(descriptor)
        ? iconImages
        : undefined;
    if (!target) return;
    appendResponsiveCandidates(
      target,
      $(element).attr("src") ?? $(element).attr("data-src"),
      $(element).attr("srcset") ?? $(element).attr("data-srcset"),
      pageUrl,
    );
  });
}

/** Collapse CDN size and format variants of the same mobile artwork. */
function mobileImageIdentity(value: string): string {
  const url = new URL(value);
  if (/googleusercontent\.com$/i.test(url.hostname)) {
    return `${url.origin}${url.pathname.replace(/=[^/]+$/, "")}`;
  }
  if (/mzstatic\.com$/i.test(url.hostname)) {
    return `${url.origin}${url.pathname.replace(/\/[^/]+$/, "")}`;
  }
  return url.toString();
}

/**
 * Find logo-like URLs nested in JSON-LD organization metadata.
 *
 * JSON-LD permits `logo` and `image` to be a URL, an object with a `url` or
 * `contentUrl`, or an array. The bounded recursive walk accepts those forms
 * without treating unrelated strings elsewhere in the document as assets.
 */
function jsonLdAssetUrls(value: unknown, depth = 0, assetContext = false): string[] {
  if (depth > 8 || value === null || value === undefined) return [];
  if (typeof value === "string") return assetContext ? [value] : [];
  if (Array.isArray(value)) {
    return value.flatMap((entry) => jsonLdAssetUrls(entry, depth + 1, assetContext));
  }
  if (!isRecord(value)) return [];

  const direct = assetContext
    ? [value.url, value.contentUrl].flatMap((entry) => (typeof entry === "string" ? [entry] : []))
    : [];
  return [
    ...direct,
    ...jsonLdAssetUrls(value.logo, depth + 1, true),
    ...jsonLdAssetUrls(value.image, depth + 1, true),
    ...jsonLdAssetUrls(value["@graph"], depth + 1, false),
  ];
}

/** Collect mobile screenshots and image objects from JSON-LD. */
function jsonLdMobileImageUrls(value: unknown, depth = 0, imageContext = false): string[] {
  if (depth > 10 || value === null || value === undefined) return [];
  if (typeof value === "string") return imageContext ? [value] : [];
  if (Array.isArray(value)) {
    return value.flatMap((entry) => jsonLdMobileImageUrls(entry, depth + 1, imageContext));
  }
  if (!isRecord(value)) return [];
  const direct = imageContext
    ? [value.url, value.contentUrl].flatMap((entry) => (typeof entry === "string" ? [entry] : []))
    : [];
  return [
    ...direct,
    ...jsonLdMobileImageUrls(value.screenshot, depth + 1, true),
    ...jsonLdMobileImageUrls(value.image, depth + 1, true),
    ...jsonLdMobileImageUrls(value.thumbnailUrl, depth + 1, true),
    ...jsonLdMobileImageUrls(value["@graph"], depth + 1, false),
  ];
}

/**
 * Discover icon, logo, and favicon URLs from an official page.
 *
 * The function only returns URLs present in page metadata or markup. When the
 * page omits an icon, it uses the conventional `/favicon.ico` URL on the same
 * origin. The logo falls back to that icon so a generated context never points
 * at the dbx-tools default artwork.
 */
export function discoverBrandAssets(html: string, pageUrl: string): DiscoveredBrandAssets {
  const $ = load(html);
  const icons: { url: string; resolution: number; index: number }[] = [];
  const logos: string[] = [];
  const inlineLogos: string[] = [];

  $("svg").each((_index, element) => {
    const descriptor = [element, ...$(element).parents().slice(0, 2).toArray()]
      .map((node) =>
        [$(node).attr("class"), $(node).attr("id"), $(node).attr("aria-label")].join(" "),
      )
      .join(" ");
    if (!/\b(?:brand|logo|wordmark)\b/i.test(descriptor)) return;
    const vector = $(element).clone().attr("xmlns", "http://www.w3.org/2000/svg");
    vector.find("script,foreignObject,image,use,style").remove();
    if (vector.find("path,rect,circle,ellipse,polygon,polyline,line,text").length === 0) return;
    const markup = $.html(vector);
    if (markup.length > 200_000) return;
    inlineLogos.push(`data:image/svg+xml;base64,${Buffer.from(markup).toString("base64")}`);
  });

  $("link[rel]").each((_index, element) => {
    const rel = ($(element).attr("rel") ?? "").toLowerCase();
    if (rel.split(/\s+/).some((part) => part === "icon" || part === "apple-touch-icon")) {
      const href = assetUrl($(element).attr("href"), pageUrl);
      if (!href || !isFirstPartyAsset(href, pageUrl) || icons.some(({ url }) => url === href)) {
        return;
      }
      icons.push({
        url: href,
        resolution: declaredIconResolution(
          $(element).attr("href"),
          rel,
          $(element).attr("sizes"),
          $(element).attr("type"),
        ),
        index: _index,
      });
    }
  });

  // Social cards (`og:image`, `twitter:image`) are share previews, not marks:
  // a same-site URL alone does not show that an image is a logo or icon.
  $('meta[property="og:logo"]').each((_index, element) => {
    appendFirstPartyCandidate(logos, $(element).attr("content"), pageUrl);
  });

  $("img").each((_index, element) => {
    const descriptor = [
      $(element).attr("alt"),
      $(element).attr("class"),
      $(element).attr("id"),
      $(element).attr("data-testid"),
    ]
      .filter(Boolean)
      .join(" ");
    if (/\b(?:brand|logo|wordmark)\b/i.test(descriptor)) {
      appendFirstPartyCandidate(logos, $(element).attr("src"), pageUrl);
    }
  });

  $('script[type="application/ld+json"]').each((_index, element) => {
    try {
      const value: unknown = JSON.parse($(element).text());
      for (const candidate of jsonLdAssetUrls(value)) {
        appendFirstPartyCandidate(logos, candidate, pageUrl);
      }
    } catch {
      return;
    }
  });

  const fallbackIcon = new URL("/favicon.ico", pageUrl).toString();
  const highestResolutionIcon = icons.sort(
    (left, right) => right.resolution - left.resolution || left.index - right.index,
  )[0]?.url;
  const icon = highestResolutionIcon ?? logos[0] ?? fallbackIcon;
  const logo = inlineLogos[0] ?? logos[0] ?? highestResolutionIcon ?? fallbackIcon;
  return {
    icon: { light: icon },
    logo: { light: logo },
    favicon: icon,
  };
}

/** One photo candidate found on an official page. */
export interface DiscoveredPhoto {
  url: string;
  /** Alternative text or caption, when the page supplies one. */
  alt?: string;
}

const NOT_A_PHOTO =
  /\b(?:avatar|badge|flag|icon|logo|pixel|placeholder|qr|spinner|sprite|wordmark)s?\b/i;

/** Collect photo candidates in page order. Size and content are checked after download. */
export function discoverPagePhotos(html: string, pageUrl: string): DiscoveredPhoto[] {
  const $ = load(html);
  const photos = new Map<string, DiscoveredPhoto>();
  const append = (value: string | undefined, description?: string) => {
    const url = assetUrl(value, pageUrl);
    if (!url || isPlaceholderAsset(url)) return;
    const { origin, pathname } = new URL(url);
    const alt = description?.replace(/\s+/g, " ").trim();
    if (/\.(?:svg|gif|ico)$/i.test(pathname)) return;
    if (NOT_A_PHOTO.test(`${pathname.replace(/[_/.-]+/g, " ")} ${alt ?? ""}`)) return;
    // Responsive variants of one file differ by query, or by a size directory before its name.
    const identity = `${origin}/${pathname.split("/").at(-1)}`;
    if (!photos.has(identity)) photos.set(identity, { url, ...(alt ? { alt } : {}) });
  };
  $("nav img, footer img").remove();
  $("img").each((_index, element) => {
    const image = $(element);
    const responsive = [
      image.attr("srcset") ?? image.attr("data-srcset"),
      image.closest("picture").find("source").first().attr("srcset"),
    ].flatMap(srcsetCandidates);
    append(
      responsive[0]?.url ?? image.attr("data-src") ?? image.attr("src"),
      image.attr("alt") || image.closest("figure").find("figcaption").text(),
    );
  });
  append(
    $('meta[property="og:image"]').attr("content"),
    $('meta[property="og:image:alt"]').attr("content"),
  );
  return [...photos.values()];
}

/** Extract an app name plus representative screenshots/icons from a store page. */
export function discoverMobileAppVisuals(
  html: string,
  pageUrl: string,
): DiscoveredMobileAppVisuals {
  const $ = load(html);
  const metadataImages: string[] = [];
  const structuredImages: string[] = [];
  const screenshotImages: string[] = [];
  const iconImages: string[] = [];
  for (const selector of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
    $(selector).each((_index, element) => {
      appendCandidate(metadataImages, $(element).attr("content"), pageUrl);
    });
  }
  $('script[type="application/ld+json"]').each((_index, element) => {
    try {
      const value: unknown = JSON.parse($(element).text());
      for (const candidate of jsonLdMobileImageUrls(value)) {
        appendCandidate(structuredImages, candidate, pageUrl);
      }
    } catch {
      return;
    }
  });
  const hostname = new URL(pageUrl).hostname.toLowerCase();
  if (hostname === "apps.apple.com") {
    appendAppleStoreVisuals($, pageUrl, iconImages, screenshotImages);
  } else if (hostname === "play.google.com") {
    appendGooglePlayVisuals($, pageUrl, iconImages, screenshotImages);
  }
  if (iconImages.length === 0 && screenshotImages.length === 0) {
    appendGenericMobileVisuals($, pageUrl, iconImages, screenshotImages);
  }
  const images: string[] = [];
  const seenImages = new Set<string>();
  for (const candidate of [
    ...iconImages,
    ...(iconImages.length === 0 ? metadataImages.slice(0, 1) : []),
    ...screenshotImages,
    ...structuredImages,
  ]) {
    const resolved = assetUrl(candidate, pageUrl);
    if (!resolved) continue;
    const identity = mobileImageIdentity(resolved);
    if (seenImages.has(identity)) continue;
    seenImages.add(identity);
    images.push(resolved);
  }
  const rawName =
    $('meta[property="og:title"]').attr("content") ?? $("h1").first().text() ?? $("title").text();
  const appName =
    rawName.replace(/\s+(?:on the App Store|- Apps on Google Play).*$/i, "").trim() ||
    new URL(pageUrl).hostname;
  const iconUrl = assetUrl(iconImages[0] ?? metadataImages[0], pageUrl);
  return { appName, ...(iconUrl ? { iconUrl } : {}), imageUrls: images.slice(0, 6) };
}
