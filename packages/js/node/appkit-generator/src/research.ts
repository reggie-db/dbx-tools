/**
 * Brand research composed from the web-search plugin's search and fetch
 * operations.
 *
 * @module
 */

import type {
  WebAssetPageFetchRequest,
  WebFontFetchRequest,
  WebFontFetchResult,
  WebImageFetchRequest,
  WebImageFetchResult,
  WebFetchRequest,
  WebFetchResult,
  WebSearchCitation,
  WebSearchPlugin,
} from "@dbx-tools/appkit-web-search";
import { log, toError, toDescription } from "@dbx-tools/shared-core";
import type {
  BrandGenerationProgressEvent,
  BrandGenerationRequest,
  BrandPackageSource,
  BrandVisualReference,
} from "@dbx-tools/shared-generator";
import { ToolStatusProgressEventSchema } from "@dbx-tools/shared-mastra";
import sharp from "sharp";
import {
  discoverBrandAssets,
  discoverMobileAppVisuals,
  discoverPagePhotos,
  isFirstPartyAsset,
  type DiscoveredPhoto,
  type DiscoveredBrandAssets,
} from "./assets.ts";
import { normalizeBrandImage } from "./images.ts";
import { brandRequestSubject } from "./schema.ts";

const logger = log.logger("brand/research");

/** Default number of cited pages fetched for one brand. */
export const DEFAULT_MAX_SOURCES = 4;

/** Default character cap for each fetched page excerpt. */
export const DEFAULT_SOURCE_MAX_LENGTH = 8_000;

/** Upper bound that prevents one request from fanning out across too many sites. */
export const MAX_SOURCES = 8;

/** Upper bound on readable characters retained from one fetched page. */
export const MAX_SOURCE_MAX_LENGTH = 20_000;

/** Markup cap used for official and mobile page asset discovery. */
export const ASSET_HTML_MAX_LENGTH = 1_500_000;

/** Search and fetch operations supplied by the registered web-search plugin. */
export interface BrandResearchClient {
  /** Search the web and return a synthesized answer with citations. */
  search: ReturnType<WebSearchPlugin["exports"]>["search"];
  /** Fetch one cited page as text or HTML. */
  fetch(request: WebFetchRequest, signal?: AbortSignal): Promise<WebFetchResult>;
  /** Fetch expanded markup for deterministic in-process asset discovery. */
  fetchAssetPage(request: WebAssetPageFetchRequest, signal?: AbortSignal): Promise<WebFetchResult>;
  /** Fetch one image for multimodal research and package export. */
  fetchImage(request: WebImageFetchRequest, signal?: AbortSignal): Promise<WebImageFetchResult>;
  /** Fetch one verified public font for self-contained package export. */
  fetchFont?(request: WebFontFetchRequest, signal?: AbortSignal): Promise<WebFontFetchResult>;
}

/** Research options controlling bounded page reads. */
export interface BrandResearchOptions {
  /** Maximum number of unique sources to fetch. */
  maxSources?: number;
  /** Maximum text characters retained from each source. */
  sourceMaxLength?: number;
  /** Receives observable workflow progress. */
  onProgress?: BrandProgressReporter;
}

/** Callback receiving one validated workflow progress event. */
export type BrandProgressReporter = (event: BrandGenerationProgressEvent) => void | Promise<void>;

function searchProgress(
  stage: BrandGenerationProgressEvent["stage"],
  onProgress?: BrandProgressReporter,
): Parameters<BrandResearchClient["search"]>[2] {
  if (!onProgress) return undefined;
  return async (event) => {
    const parsed = ToolStatusProgressEventSchema.safeParse(event);
    if (!parsed.success) return;
    const { message, detail, url } = parsed.data;
    await onProgress({
      type: "progress",
      stage,
      status: "running",
      message,
      ...(detail ? { detail } : {}),
      ...(url && publicHttpsUrl(url) ? { url } : {}),
    });
  };
}

/** One selected source and the text made available to synthesis. */
export interface BrandResearchSource extends BrandPackageSource {
  /** Readable page text, omitted when the fetch failed. */
  content?: string;
}

/** Search answer, fetched sources, and official-page markup used by generation. */
export interface BrandResearch {
  /** Web-search model's evidence summary. */
  answer: string;
  /** Endpoint or fallback that ran the web search. */
  model: string;
  /** Selected and deduplicated citations. */
  sources: BrandResearchSource[];
  /** URL of the first source selected as the likely official page. */
  officialPageUrl: string;
  /** Raw markup used only for deterministic asset discovery. */
  officialPageHtml?: string;
  /** Downloaded, normalized official or app-store artwork stored as base64 data URLs. */
  assets?: DiscoveredBrandAssets;
  /** Downloaded official-site icon retained for final visual comparison. */
  officialIcon?: BrandResearchVisualImage;
  /** App-store references and official website photos. */
  visualReferences: BrandResearchVisualReference[];
}

/** Fetched image retained in memory for multimodal synthesis. */
export interface BrandResearchVisualImage {
  url: string;
  /** What the image shows, from its page. */
  alt?: string;
  /** Pixel size of the normalized image. */
  width?: number;
  height?: number;
  /** App icon candidates are eligible as brand artwork fallbacks. */
  role?: "icon" | "reference";
  contentType?: string;
  data?: Uint8Array;
  /** Pixel width before bounded normalization, when readable. */
  sourceWidth?: number;
  /** Pixel height before bounded normalization, when readable. */
  sourceHeight?: number;
  /** Whether the downloaded source format exposed an alpha channel. */
  sourceHasAlpha?: boolean;
}

/** Mobile-store page plus downloaded visual references. */
export interface BrandResearchVisualReference extends Omit<BrandVisualReference, "images"> {
  images: BrandResearchVisualImage[];
}

/** Build the focused, first-party search request for a brand. */
export function brandResearchQuery(request: BrandGenerationRequest): string {
  const subject = brandRequestSubject(request);
  const website = request.website ? ` The known official website is ${request.website}.` : "";
  return toDescription(`
    Research the official brand identity and design direction for "${subject}".${website}
    The broader brief is: ${request.prompt ?? subject}.
    Prefer first-party sources and cite the official website first. Identify
    the canonical and short names, current tagline, plain-language
    description, audiences, writing tone, brand colors as hex values,
    typography, documentation, source repository, logo, icon, and favicon. If
    the official site serves a custom web font, include its direct first-party
    HTTPS WOFF2, WOFF, TTF, or OTF file URL plus the font family and format.
    Distinguish documented facts from reasonable visual inferences.
  `);
}

type MobilePlatform = Exclude<BrandVisualReference["platform"], "web">;

/** Build a targeted mobile-store search query for visual references. */
function mobileStoreQuery(request: BrandGenerationRequest, platform: MobilePlatform): string {
  const subject = brandRequestSubject(request);
  const site = platform === "ios" ? "apps.apple.com" : "play.google.com/store/apps";
  return `site:${site} ${JSON.stringify(subject)} official app`;
}

/** Find one matching store page and download representative images. */
async function researchMobileStore(
  request: BrandGenerationRequest,
  platform: MobilePlatform,
  client: BrandResearchClient,
  onProgress?: BrandProgressReporter,
  signal?: AbortSignal,
): Promise<BrandResearchVisualReference | undefined> {
  const platformName = platform === "ios" ? "the iOS App Store" : "Google Play";
  try {
    await onProgress?.({
      type: "progress",
      stage: "visuals",
      status: "running",
      message: `Searching ${platformName} for visual references`,
    });
    const search = await client.search(
      { query: mobileStoreQuery(request, platform) },
      signal,
      searchProgress("visuals", onProgress),
    );
    const expectedHost = platform === "ios" ? "apps.apple.com" : "play.google.com";
    const pageUrl = search.citations
      .map(({ url }) => publicHttpsUrl(url))
      .find((url) => url && new URL(url).hostname === expectedHost);
    if (!pageUrl) {
      await onProgress?.({
        type: "progress",
        stage: "visuals",
        status: "running",
        message: `No matching app found on ${platformName}`,
      });
      return undefined;
    }
    await onProgress?.({
      type: "progress",
      stage: "visuals",
      status: "running",
      message: `Reading ${platformName} listing`,
      url: pageUrl,
    });
    const page = await client.fetchAssetPage(
      { url: pageUrl, maxLength: ASSET_HTML_MAX_LENGTH },
      signal,
    );
    const discovered = discoverMobileAppVisuals(page.content, page.url);
    const imageUrls = discovered.imageUrls.slice(0, 4);
    let completedImages = 0;
    const images = await Promise.all(
      imageUrls.map(async (url): Promise<BrandResearchVisualImage> => {
        const role = url === discovered.iconUrl ? "icon" : "reference";
        try {
          await onProgress?.({
            type: "progress",
            stage: "visuals",
            status: "running",
            message: `Reading an image from ${platformName}`,
            url,
          });
          const image = await client.fetchImage({ url }, signal);
          const metadata = await sharp(image.data).metadata();
          const normalized = await normalizeBrandImage(
            image.data,
            role === "icon" ? "iconReference" : "reference",
            signal,
          );
          return {
            url: image.url,
            role,
            ...normalized,
            ...(metadata.width ? { sourceWidth: metadata.width } : {}),
            ...(metadata.height ? { sourceHeight: metadata.height } : {}),
            ...(metadata.hasAlpha !== undefined ? { sourceHasAlpha: metadata.hasAlpha } : {}),
          };
        } catch (error) {
          signal?.throwIfAborted();
          logger.warn("mobile-image-fetch-failed", {
            platform,
            url,
            error: toError(error),
          });
          await onProgress?.({
            type: "progress",
            stage: "visuals",
            status: "warning",
            message: `Could not download an image from ${platformName}; continuing`,
            url,
          });
          return { url, role };
        } finally {
          completedImages += 1;
          await onProgress?.({
            type: "progress",
            stage: "visuals",
            status: "running",
            message: `Reviewed ${completedImages} of ${imageUrls.length} images from ${platformName}`,
            current: completedImages,
            total: imageUrls.length,
            url,
          });
        }
      }),
    );
    return {
      platform,
      appName: discovered.appName,
      pageUrl: page.url,
      images,
    };
  } catch (error) {
    signal?.throwIfAborted();
    logger.warn("mobile-store-research-failed", {
      platform,
      error: toError(error),
    });
    await onProgress?.({
      type: "progress",
      stage: "visuals",
      status: "warning",
      message: `Could not read ${platformName}; continuing without it`,
    });
    return undefined;
  }
}

/** Website photos kept for one brand, and how many candidates are downloaded to find them. */
const PHOTO_LIMIT = 6;
const PHOTO_CANDIDATES = 18;
const PHOTO_PAGES = 5;

/** Smallest photo that can fill part of a page, and the least detail that sets it apart from flat art. */
const PHOTO_MIN_WIDTH = 900;
const PHOTO_MIN_HEIGHT = 500;
const PHOTO_MIN_ENTROPY = 6;

async function researchPhoto(
  { url, alt }: DiscoveredPhoto,
  client: BrandResearchClient,
  signal?: AbortSignal,
): Promise<BrandResearchVisualImage | undefined> {
  try {
    const image = await client.fetchImage({ url }, signal);
    const { width, height, hasAlpha } = await sharp(image.data).metadata();
    if (!width || !height || width < PHOTO_MIN_WIDTH || height < PHOTO_MIN_HEIGHT) return undefined;
    if (hasAlpha || (await sharp(image.data).stats()).entropy < PHOTO_MIN_ENTROPY) return undefined;
    const normalized = await normalizeBrandImage(image.data, "photo", signal);
    const size = await sharp(normalized.data).metadata();
    return {
      url: image.url,
      role: "reference",
      ...(alt ? { alt } : {}),
      ...normalized,
      ...(size.width ? { width: size.width } : {}),
      ...(size.height ? { height: size.height } : {}),
      sourceWidth: width,
      sourceHeight: height,
    };
  } catch (error) {
    signal?.throwIfAborted();
    logger.debug("website-photo-unavailable", { url, error: toError(error) });
    return undefined;
  }
}

/** Collect large photos from the official site and its newsroom. Failure leaves the brand without them. */
async function researchWebsitePhotos(
  request: BrandGenerationRequest,
  official: { url: string; html?: string },
  sources: readonly BrandResearchSource[],
  client: BrandResearchClient,
  onProgress?: BrandProgressReporter,
  signal?: AbortSignal,
): Promise<BrandResearchVisualReference | undefined> {
  const host = new URL(official.url).hostname.replace(/^www\./, "");
  await onProgress?.({
    type: "progress",
    stage: "visuals",
    status: "running",
    message: `Looking for photos on ${host}`,
    url: official.url,
  });
  const newsroom = await client
    .search(
      {
        query: `site:${host} ${brandRequestSubject(request)} newsroom photos of customers and products`,
      },
      signal,
    )
    .catch((error: unknown) => {
      signal?.throwIfAborted();
      logger.debug("newsroom-search-failed", { error: toError(error) });
      return { citations: [] };
    });
  const pages = new Set(
    [...sources, ...newsroom.citations]
      .map(({ url }) => publicHttpsUrl(url))
      .filter((url): url is string => Boolean(url && isFirstPartyAsset(url, official.url))),
  );
  pages.delete(official.url);
  const found = await Promise.all([
    official.html ? discoverPagePhotos(official.html, official.url) : [],
    ...[...pages].slice(0, PHOTO_PAGES).map(async (url) => {
      try {
        const page = await client.fetchAssetPage({ url, maxLength: ASSET_HTML_MAX_LENGTH }, signal);
        return discoverPagePhotos(page.content, page.url);
      } catch (error) {
        signal?.throwIfAborted();
        logger.debug("photo-page-unavailable", { url, error: toError(error) });
        return [];
      }
    }),
  ]);
  // Take pages in turn, so one gallery does not supply every photo.
  const candidates = new Map<string, DiscoveredPhoto>();
  for (let index = 0; index < Math.max(...found.map(({ length }) => length)); index += 1) {
    for (const photos of found) {
      const photo = photos[index];
      if (photo && !candidates.has(photo.url)) candidates.set(photo.url, photo);
    }
  }
  const images = (
    await Promise.all(
      [...candidates.values()]
        .slice(0, PHOTO_CANDIDATES)
        .map((photo) => researchPhoto(photo, client, signal)),
    )
  )
    .filter((image) => image !== undefined)
    .slice(0, PHOTO_LIMIT);
  await onProgress?.({
    type: "progress",
    stage: "visuals",
    status: "running",
    message: `Found ${images.length} photos on ${host}`,
    url: official.url,
  });
  return images.length
    ? { platform: "web", appName: host, pageUrl: official.url, images }
    : undefined;
}

/** Return a normalized public HTTPS URL or `undefined`. */
function publicHttpsUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}

/** Compute a small first-party likelihood score while preserving search order. */
function sourceScore(
  citation: WebSearchCitation,
  request: BrandGenerationRequest,
  index: number,
): number {
  const url = new URL(citation.url);
  const subject = brandRequestSubject(request);
  const knownWebsite = request.website ? new URL(request.website) : undefined;
  const normalizedName = subject.toLowerCase().replace(/[^a-z\d]/g, "");
  const normalizedHost = url.hostname.toLowerCase().replace(/[^a-z\d]/g, "");
  const sameKnownOrigin = knownWebsite?.origin === url.origin ? 1_000 : 0;
  const hostMatchesName =
    normalizedName.length >= 3 &&
    (normalizedHost.includes(normalizedName) || normalizedName.includes(normalizedHost))
      ? 100
      : 0;
  const titleMatchesName = citation.title?.toLowerCase().includes(subject.toLowerCase()) ? 10 : 0;
  return sameKnownOrigin + hostMatchesName + titleMatchesName - index;
}

/** Select unique HTTPS citations and put the likely official page first. */
function selectSources(
  citations: readonly WebSearchCitation[],
  request: BrandGenerationRequest,
  maxSources: number,
): WebSearchCitation[] {
  const subject = brandRequestSubject(request);
  const candidates = request.website
    ? [{ url: request.website, title: `${subject} official website` }, ...citations]
    : [...citations];
  const unique = new Map<string, WebSearchCitation>();
  for (const citation of candidates) {
    const url = publicHttpsUrl(citation.url);
    if (url && !unique.has(url)) unique.set(url, { ...citation, url });
  }
  return [...unique.values()]
    .map((citation, index) => ({ citation, score: sourceScore(citation, request, index) }))
    .sort((left, right) => right.score - left.score)
    .slice(0, maxSources)
    .map(({ citation }) => citation);
}

/** Fetch one citation as readable text without failing the whole research pass. */
async function fetchSource(
  client: BrandResearchClient,
  citation: WebSearchCitation,
  sourceMaxLength: number,
  onComplete: (source: BrandResearchSource) => void | Promise<void>,
  signal?: AbortSignal,
): Promise<BrandResearchSource> {
  let source: BrandResearchSource;
  try {
    const page = await client.fetch(
      { url: citation.url, format: "text", maxLength: sourceMaxLength },
      signal,
    );
    source = {
      ...citation,
      url: page.url,
      ...(page.title ? { title: page.title } : {}),
      fetched: true,
      content: page.content,
    };
  } catch (error) {
    signal?.throwIfAborted();
    logger.warn("source-fetch-failed", {
      url: citation.url,
      error: toError(error),
    });
    source = { ...citation, fetched: false };
  }
  await onComplete(source);
  return source;
}

/**
 * Search for a brand, fetch a bounded set of cited pages, and retain the first
 * page's markup for logo and favicon discovery.
 */
export async function researchBrand(
  request: BrandGenerationRequest,
  client: BrandResearchClient,
  options: BrandResearchOptions = {},
  signal?: AbortSignal,
): Promise<BrandResearch> {
  const subject = brandRequestSubject(request);
  const maxSources = Math.min(Math.max(1, options.maxSources ?? DEFAULT_MAX_SOURCES), MAX_SOURCES);
  const sourceMaxLength = Math.max(
    1,
    Math.min(options.sourceMaxLength ?? DEFAULT_SOURCE_MAX_LENGTH, MAX_SOURCE_MAX_LENGTH),
  );
  await options.onProgress?.({
    type: "progress",
    stage: "search",
    status: "running",
    message: `Searching for official ${subject} brand sources`,
  });
  const searchPromise = client
    .search(
      { query: brandResearchQuery(request) },
      signal,
      searchProgress("search", options.onProgress),
    )
    .then(async (result) => {
      await options.onProgress?.({
        type: "progress",
        stage: "search",
        status: "complete",
        message: `Found ${result.citations.length} candidate web sources`,
      });
      return result;
    })
    .catch(async (error: unknown) => {
      signal?.throwIfAborted();
      logger.warn("brand-search-failed", { error: toError(error) });
      await options.onProgress?.({
        type: "progress",
        stage: "search",
        status: "warning",
        message:
          "Brand search unavailable; continuing with the supplied website and available app references",
      });
      return { answer: "", model: "unavailable", citations: [] };
    });
  const [search, iosReference, androidReference] = await Promise.all([
    searchPromise,
    researchMobileStore(request, "ios", client, options.onProgress, signal),
    researchMobileStore(request, "android", client, options.onProgress, signal),
  ]);
  const visualReferences = [iosReference, androidReference].filter(
    (reference): reference is BrandResearchVisualReference => reference !== undefined,
  );
  await options.onProgress?.({
    type: "progress",
    stage: "visuals",
    status: "complete",
    message: `Reviewed ${visualReferences.length} mobile app references`,
    current: visualReferences.length,
    total: 2,
  });
  const citations = selectSources(search.citations, request, maxSources);
  if (citations.length === 0) {
    citations.push(
      ...selectSources(
        visualReferences.map(({ pageUrl, appName }) => ({ url: pageUrl, title: appName })),
        request,
        maxSources,
      ),
    );
  }
  if (citations.length === 0) {
    await options.onProgress?.({
      type: "progress",
      stage: "search",
      status: "error",
      message: "No public brand sources found. Add the official website and try again.",
    });
    throw new Error(`Brand research for "${subject}" returned no public HTTPS sources to fetch.`);
  }
  let completedSources = 0;
  await options.onProgress?.({
    type: "progress",
    stage: "fetch",
    status: "running",
    message: `Reading 0 of ${citations.length} sources`,
    current: 0,
    total: citations.length,
  });

  const official = citations[0];
  await options.onProgress?.({
    type: "progress",
    stage: "assets",
    status: "running",
    message: "Inspecting official page artwork",
    url: official.url,
  });
  const [sources, officialHtml] = await Promise.all([
    Promise.all(
      citations.map(async (citation) => {
        await options.onProgress?.({
          type: "progress",
          stage: "fetch",
          status: "running",
          message: `Reading ${citation.title || new URL(citation.url).hostname}`,
          url: citation.url,
        });
        return fetchSource(
          client,
          citation,
          sourceMaxLength,
          async (source) => {
            completedSources += 1;
            await options.onProgress?.({
              type: "progress",
              stage: "fetch",
              status: source.fetched ? "running" : "warning",
              message: source.fetched
                ? `Read ${source.title || new URL(source.url).hostname}`
                : `Could not read ${source.title || new URL(source.url).hostname}; continuing`,
              url: source.url,
              current: completedSources,
              total: citations.length,
            });
          },
          signal,
        );
      }),
    ),
    client
      .fetchAssetPage(
        {
          url: official.url,
          maxLength: ASSET_HTML_MAX_LENGTH,
        },
        signal,
      )
      .catch((error: unknown) => {
        signal?.throwIfAborted();
        logger.warn("official-page-html-fetch-failed", {
          url: official.url,
          error: toError(error),
        });
        return undefined;
      }),
  ]);
  await options.onProgress?.({
    type: "progress",
    stage: "fetch",
    status: "complete",
    message: `Read ${sources.filter(({ fetched }) => fetched).length} of ${sources.length} sources`,
    current: sources.filter(({ fetched }) => fetched).length,
    total: sources.length,
  });
  if (!search.answer.trim() && !sources.some((source) => source.content?.trim())) {
    await options.onProgress?.({
      type: "progress",
      stage: "fetch",
      status: "error",
      message: "No readable brand evidence is available. Check the official website and try again.",
    });
    throw new Error(`Brand research for "${subject}" could not read any evidence.`);
  }
  const officialPageUrl = officialHtml?.url ?? official.url;
  const discovered = discoverBrandAssets(officialHtml?.content ?? "", officialPageUrl);
  const downloads = new Map<string, ReturnType<BrandResearchClient["fetchImage"]>>();
  const downloaded = async (url: string): Promise<{ data: Uint8Array; resolvedUrl: string }> => {
    if (url.startsWith("data:image/svg+xml;base64,")) {
      return {
        data: Buffer.from(url.slice(url.indexOf(",") + 1), "base64"),
        resolvedUrl: officialPageUrl,
      };
    }
    let download = downloads.get(url);
    if (!download) {
      download = client.fetchImage({ url }, signal);
      downloads.set(url, download);
    }
    const image = await download;
    return { data: image.data, resolvedUrl: image.url };
  };
  const embedded = async (url: string, purpose: "logo" | "icon" | "favicon") => {
    const inline = url.startsWith("data:image/svg+xml;base64,");
    const progressUrl = inline ? officialPageUrl : url;
    try {
      await options.onProgress?.({
        type: "progress",
        stage: "assets",
        status: "running",
        message: `Downloading brand ${purpose}`,
        url: progressUrl,
      });
      const { data } = await downloaded(url);
      const normalized = await normalizeBrandImage(data, purpose, signal);
      return `data:${normalized.contentType};base64,${Buffer.from(normalized.data).toString("base64")}`;
    } catch (error) {
      signal?.throwIfAborted();
      logger.warn("brand-image-download-failed", {
        url: progressUrl,
        purpose,
        error: toError(error),
      });
      await options.onProgress?.({
        type: "progress",
        stage: "assets",
        status: "warning",
        message: `Could not embed brand ${purpose}; keeping its source URL`,
        url: progressUrl,
      });
      return undefined;
    }
  };
  const officialIcon = async (): Promise<BrandResearchVisualImage | undefined> => {
    try {
      const { data, resolvedUrl } = await downloaded(discovered.icon.light);
      const metadata = await sharp(data)
        .metadata()
        .catch(() => undefined);
      const normalized = await normalizeBrandImage(data, "iconReference", signal);
      return {
        url: resolvedUrl,
        role: "icon",
        ...normalized,
        ...(metadata?.width ? { sourceWidth: metadata.width } : {}),
        ...(metadata?.height ? { sourceHeight: metadata.height } : {}),
        ...(metadata?.hasAlpha !== undefined ? { sourceHasAlpha: metadata.hasAlpha } : {}),
      };
    } catch (error) {
      signal?.throwIfAborted();
      logger.debug("official-icon-reference-unavailable", { error: toError(error) });
      return undefined;
    }
  };
  const [logo, icon, favicon, officialIconReference, photos] = await Promise.all([
    embedded(discovered.logo.light, "logo"),
    embedded(discovered.icon.light, "icon"),
    embedded(discovered.favicon, "favicon"),
    officialIcon(),
    researchWebsitePhotos(
      request,
      { url: officialPageUrl, ...(officialHtml ? { html: officialHtml.content } : {}) },
      sources,
      client,
      options.onProgress,
      signal,
    ),
  ]);
  if (photos) visualReferences.push(photos);
  const appIcon = visualReferences
    .flatMap((reference) => reference.images)
    .find((image) => image.role === "icon" && image.data);
  const appAsset = async (purpose: "logo" | "icon" | "favicon") => {
    if (!appIcon?.data) return undefined;
    const normalized = await normalizeBrandImage(appIcon.data, purpose, signal);
    return `data:${normalized.contentType};base64,${Buffer.from(normalized.data).toString("base64")}`;
  };
  const [appLogo, appIconImage, appFavicon] = await Promise.all([
    logo ? undefined : appAsset("logo"),
    icon ? undefined : appAsset("icon"),
    favicon ? undefined : appAsset("favicon"),
  ]);
  const resolvedLogo = logo ?? appLogo;
  const resolvedIcon = icon ?? appIconImage;
  const resolvedFavicon = favicon ?? appFavicon;
  const appIconPage = appIcon
    ? visualReferences.find((reference) => reference.images.includes(appIcon))?.pageUrl
    : undefined;
  const httpsSource = (value: string) => (/^https:\/\//i.test(value) ? { source: value } : {});
  // Official markup is verified evidence. A mobile icon is a verified icon, but
  // standing in for a missing logo it is only a placeholder. Discovery is
  // light-only, so no dark variant is claimed.
  const evidence = (official: boolean, purpose: "logo" | "icon", discoveredUrl: string) =>
    official
      ? { status: "verified" as const, ...httpsSource(discoveredUrl), page: officialPageUrl }
      : {
          status: purpose === "logo" ? ("placeholder" as const) : ("verified" as const),
          ...(appIcon ? httpsSource(appIcon.url) : {}),
          ...(appIconPage ? { page: appIconPage } : {}),
        };
  const assets =
    resolvedLogo && resolvedIcon && resolvedFavicon
      ? {
          logo: {
            light: resolvedLogo,
            availability: {
              light: evidence(Boolean(logo), "logo", discovered.logo.light),
              dark: { status: "absent" as const },
            },
          },
          icon: {
            light: resolvedIcon,
            availability: {
              light: evidence(Boolean(icon), "icon", discovered.icon.light),
              dark: { status: "absent" as const },
            },
          },
          favicon: resolvedFavicon,
        }
      : undefined;
  const usedAppIcon = Boolean(appIcon && (!logo || !icon || !favicon));
  await options.onProgress?.({
    type: "progress",
    stage: "assets",
    status: assets ? "complete" : "warning",
    message: usedAppIcon
      ? "Used mobile app artwork where official artwork was unavailable"
      : assets
        ? "Found official page artwork"
        : "No reusable official or app icon found; deriving a fallback from the brand identity",
    url: officialHtml?.url ?? official.url,
  });

  return {
    answer: search.answer,
    model: search.model,
    sources,
    officialPageUrl,
    ...(assets ? { assets } : {}),
    ...(officialIconReference ? { officialIcon: officialIconReference } : {}),
    ...(officialHtml ? { officialPageHtml: officialHtml.content } : {}),
    visualReferences,
  };
}
