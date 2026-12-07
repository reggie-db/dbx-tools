/**
 * Page fetching with Chrome TLS and HTTP impersonation through `impit`.
 * Hosts without its native binary retain `got-scraping` browser-like requests.
 * {@link runWebFetch}
 * enforces the URL allow-list (an explicit fetch of a disallowed URL is
 * refused, not silently emptied), fetches with the plugin's timeout, and
 * returns either the raw HTML or a readable plain-text reduction, capped at
 * the configured length.
 *
 * HTML-to-text conversion uses the package's parser-backed reduction.
 *
 * @module
 */

import { log } from "@dbx-tools/shared-core";
import { assertFetchUrlAllowed } from "./_fetch-url.ts";
import { BROWSER_PROFILE, readPublicWeb } from "./_http.ts";
import { toCallSettings, webFetchExecuteDefaults } from "./defaults.ts";
import { decodeHtmlEntities, htmlToText } from "./html-text.ts";
import {
  executeRead,
  toWebSearchRuntime,
  type WebSearchRuntime,
  type WebSearchRuntimeInput,
} from "./runtime.ts";
import type { WebFetchRequest, WebFetchResult } from "./schema.ts";

const logger = log.logger("web-search/fetch");
const DEFAULT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const DEFAULT_FONT_MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_ASSET_PAGE_MAX_LENGTH = 1_500_000;

/** Input for a policy-checked HTML fetch used by in-process asset discovery. */
export interface WebAssetPageFetchRequest {
  /** Public HTTPS page URL. */
  url: string;
  /** Maximum returned markup length. Defaults to 1.5 million characters. */
  maxLength?: number;
}

/** Input for a policy-checked binary image fetch. */
export interface WebImageFetchRequest {
  /** Public HTTPS image URL. */
  url: string;
  /** Maximum accepted response size. Defaults to 5 MiB. */
  maxBytes?: number;
}

/** Binary image fetched through the web-search runtime's URL policy. */
export interface WebImageFetchResult {
  /** Final URL after redirects. */
  url: string;
  /** Image media type returned by the server. */
  contentType: string;
  /** Fetched image bytes. */
  data: Uint8Array;
}

/** Input for a policy-checked binary font fetch. */
export interface WebFontFetchRequest {
  /** Public HTTPS font-file URL. */
  url: string;
  /** Maximum accepted response size. Defaults to 2 MiB. */
  maxBytes?: number;
}

/** Binary font fetched through the web-search runtime's URL policy. */
export interface WebFontFetchResult {
  /** Final URL after redirects. */
  url: string;
  /** Font media type returned by the server. */
  contentType: string;
  /** Fetched font bytes. */
  data: Uint8Array;
}

/** The slice of a got-scraping response this module reads. */
interface FetchedPage {
  url: string;
  statusCode: number;
  contentType: string | undefined;
  body: string;
}

/** Pull the <title> text out of an HTML document, when present. */
function extractTitle(html: string): string | undefined {
  const match = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = match?.[1] ? decodeHtmlEntities(match[1]).trim() : "";
  return title.length > 0 ? title : undefined;
}

/** Truncate `text` to `max` chars, reporting whether it was cut. */
function truncate(text: string, max: number): { content: string; truncated: boolean } {
  if (text.length <= max) return { content: text, truncated: false };
  return { content: text.slice(0, max), truncated: true };
}

/** Fetch and cache one raw page before caller-specific output reduction. */
async function fetchPage(
  requestUrl: string,
  runtime: WebSearchRuntime,
  signal?: AbortSignal,
): Promise<FetchedPage> {
  const { config } = runtime;
  await assertFetchUrlAllowed(requestUrl, config.allowList);
  const page = await executeRead(
    runtime,
    "page-fetch",
    toCallSettings(webFetchExecuteDefaults, config.timeoutMs, [
      "web-search",
      "fetch",
      BROWSER_PROFILE,
      requestUrl,
      ...config.allowList.patterns,
    ]),
    async (executeSignal): Promise<FetchedPage> => {
      const response = await readPublicWeb(requestUrl, {
        allowList: config.allowList,
        timeoutMs: config.timeoutMs,
        signal: executeSignal,
      });
      const body = response.body.toString("utf8");
      const title = extractTitle(body);
      if (
        title &&
        /^(?:just a moment|access denied|attention required|pardon our interruption|robot check)\b/i.test(
          title,
        )
      ) {
        throw new Error("Website returned an access challenge instead of page content");
      }
      return {
        url: response.url ?? requestUrl,
        statusCode: response.statusCode,
        contentType: response.contentType,
        body,
      };
    },
    signal,
  );
  await assertFetchUrlAllowed(page.url, config.allowList);
  if (page.statusCode < 200 || page.statusCode >= 300) {
    throw new Error(`Web request failed with HTTP ${page.statusCode}`);
  }
  return page;
}

/**
 * Fetch a single URL and return its content in the requested format.
 *
 * Throws when the URL is not permitted by the allow-list (the visible,
 * correctable failure the design calls for on the fetch path). The request's
 * `maxLength` narrows (never widens) the plugin's `fetchMaxLength` cap.
 * `signal` cancels the in-flight fetch.
 */
export async function runWebFetch(
  request: WebFetchRequest,
  runtimeOrConfig: WebSearchRuntimeInput,
  signal?: AbortSignal,
): Promise<WebFetchResult> {
  const runtime = toWebSearchRuntime(runtimeOrConfig);
  const { config } = runtime;
  const cap = Math.min(request.maxLength ?? config.fetchMaxLength, config.fetchMaxLength);
  const page = await fetchPage(request.url, runtime, signal);

  const isHtml = !page.contentType || /html|xml/i.test(page.contentType);
  const rawContent = request.format === "html" || !isHtml ? page.body : htmlToText(page.body);
  const { content, truncated } = truncate(rawContent, cap);
  const title = isHtml ? extractTitle(page.body) : undefined;

  logger.debug("fetched", {
    url: page.url,
    status: page.statusCode,
    bytes: page.body.length,
    returned: content.length,
    ...(truncated ? { truncated: true } : {}),
  });

  return {
    url: page.url,
    status: page.statusCode,
    ...(page.contentType ? { contentType: page.contentType } : {}),
    ...(title ? { title } : {}),
    content,
    truncated,
  };
}

/**
 * Fetch bounded raw markup for deterministic in-process asset discovery.
 *
 * This does not widen the model-facing `web_fetch` cap.
 */
export async function runWebAssetPageFetch(
  request: WebAssetPageFetchRequest,
  runtimeOrConfig: WebSearchRuntimeInput,
  signal?: AbortSignal,
): Promise<WebFetchResult> {
  const runtime = toWebSearchRuntime(runtimeOrConfig);
  const cap = Math.min(
    Math.max(1, request.maxLength ?? DEFAULT_ASSET_PAGE_MAX_LENGTH),
    DEFAULT_ASSET_PAGE_MAX_LENGTH,
  );
  const page = await fetchPage(request.url, runtime, signal);
  const { content, truncated } = truncate(page.body, cap);
  const title = extractTitle(page.body);
  return {
    url: page.url,
    status: page.statusCode,
    ...(page.contentType ? { contentType: page.contentType } : {}),
    ...(title ? { title } : {}),
    content,
    truncated,
  };
}

/** Fetch one public image while preserving URL policy, timeout, and redirect checks. */
export async function runWebImageFetch(
  request: WebImageFetchRequest,
  runtimeOrConfig: WebSearchRuntimeInput,
  signal?: AbortSignal,
): Promise<WebImageFetchResult> {
  const runtime = toWebSearchRuntime(runtimeOrConfig);
  const { config } = runtime;
  const maxBytes = Math.max(1, request.maxBytes ?? DEFAULT_IMAGE_MAX_BYTES);
  await assertFetchUrlAllowed(request.url, config.allowList);
  const page = await executeRead(
    runtime,
    "image-fetch",
    {
      default: {
        cache: { enabled: false },
        retry: { enabled: true, attempts: 2 },
        timeout: config.timeoutMs,
      },
    },
    async (executeSignal) => {
      const response = await readPublicWeb(request.url, {
        allowList: config.allowList,
        timeoutMs: config.timeoutMs,
        signal: executeSignal,
        maxBytes,
        accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
      });
      const contentType = String(response.contentType ?? "")
        .split(";")[0]!
        .trim()
        .toLowerCase()
        .replace(/^images\//, "image/");
      if (!contentType.startsWith("image/")) {
        throw new TypeError(`Expected an image response, received ${contentType || "unknown"}`);
      }
      if (response.body.byteLength > maxBytes) {
        throw new RangeError(`Image response exceeds ${maxBytes} bytes`);
      }
      return {
        url: response.url ?? request.url,
        contentType,
        data: new Uint8Array(response.body),
      };
    },
    signal,
    false,
  );
  await assertFetchUrlAllowed(page.url, config.allowList);
  return page;
}

/** Fetch one public font while preserving URL policy, timeout, and redirect checks. */
export async function runWebFontFetch(
  request: WebFontFetchRequest,
  runtimeOrConfig: WebSearchRuntimeInput,
  signal?: AbortSignal,
): Promise<WebFontFetchResult> {
  const runtime = toWebSearchRuntime(runtimeOrConfig);
  const { config } = runtime;
  const maxBytes = Math.max(1, request.maxBytes ?? DEFAULT_FONT_MAX_BYTES);
  await assertFetchUrlAllowed(request.url, config.allowList);
  const font = await executeRead(
    runtime,
    "font-fetch",
    {
      default: {
        cache: { enabled: false },
        retry: { enabled: true, attempts: 2 },
        timeout: config.timeoutMs,
      },
    },
    async (executeSignal) => {
      const response = await readPublicWeb(request.url, {
        allowList: config.allowList,
        timeoutMs: config.timeoutMs,
        signal: executeSignal,
        maxBytes,
        accept:
          "font/woff2,font/woff,font/ttf,font/otf,application/font-woff,application/octet-stream;q=0.5,*/*;q=0.1",
      });
      const contentType = String(response.contentType ?? "")
        .split(";")[0]!
        .trim()
        .toLowerCase();
      if (response.body.byteLength > maxBytes) {
        throw new RangeError(`Font response exceeds ${maxBytes} bytes`);
      }
      return {
        url: response.url ?? request.url,
        contentType,
        data: new Uint8Array(response.body),
      };
    },
    signal,
    false,
  );
  await assertFetchUrlAllowed(font.url, config.allowList);
  return font;
}
