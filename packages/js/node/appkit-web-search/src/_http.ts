import { once } from "node:events";
import { Readable } from "node:stream";
import { log } from "@dbx-tools/shared-core";
import { gotScraping, type Response as GotResponse } from "got-scraping";
import type { ImpitResponse, RequestInit as ImpitRequestInit } from "impit";
import { assertFetchUrlAllowed } from "./_fetch-url.ts";
import type { UrlAllowList } from "./allowlist.ts";

const logger = log.logger("web-search/http");
export const BROWSER_PROFILE = "chrome";
const MAX_REDIRECTS = 10;
const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;

type BrowserResponse = Pick<ImpitResponse, "status" | "headers" | "url" | "body">;
type BrowserRequestOptions = Pick<ImpitRequestInit, "signal" | "timeout" | "headers">;

interface BrowserHttp {
  fetch(url: string, options: BrowserRequestOptions): Promise<BrowserResponse>;
}

/** Load native browser impersonation, retaining browser-like GETs on unsupported hosts. */
export async function createBrowserHttp(
  load: () => Promise<typeof import("impit")> = () => import("impit"),
): Promise<BrowserHttp> {
  try {
    const { Impit } = await load();
    return new Impit({ browser: BROWSER_PROFILE, followRedirects: false });
  } catch {
    logger.warn("native-browser-transport-unavailable", {
      fallback: "got-scraping",
      browser: BROWSER_PROFILE,
    });
    return {
      async fetch(url, options) {
        const request = gotScraping.stream({
          url,
          http2: false,
          useHeaderGenerator: true,
          headerGeneratorOptions: { browsers: [{ name: BROWSER_PROFILE }], devices: ["desktop"] },
          followRedirect: false,
          throwHttpErrors: false,
          retry: { limit: 0 },
          timeout: { request: options.timeout ?? undefined },
          headers: options.headers ? Object.fromEntries(new Headers(options.headers)) : {},
          ...(options.signal ? { signal: options.signal } : {}),
        });
        const [response] = (await once(request, "response")) as [GotResponse];
        const headers = new Headers();
        for (const [name, value] of Object.entries(response.headers)) {
          if (Array.isArray(value)) value.forEach((entry) => headers.append(name, entry));
          else if (value !== undefined) headers.set(name, value);
        }
        return {
          status: response.statusCode,
          headers,
          url: response.url,
          body: Readable.toWeb(request) as ReadableStream<Uint8Array>,
        };
      },
    };
  }
}

export const browserHttp = createBrowserHttp();

/** Policy applied to every public-web GET, including each redirect and streamed body. */
export interface PublicWebReadOptions {
  allowList: UrlAllowList;
  timeoutMs: number;
  signal?: AbortSignal;
  maxBytes?: number;
  accept?: string;
}

/** Read public web content without forwarding application credentials or cookies. */
export async function readPublicWeb(
  url: string,
  options: PublicWebReadOptions,
  transport?: Awaited<typeof browserHttp>,
) {
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const deadline = AbortSignal.timeout(options.timeoutMs);
  const signal = options.signal ? AbortSignal.any([options.signal, deadline]) : deadline;
  signal.throwIfAborted();
  const client = transport ?? (await browserHttp);
  let target = url;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    signal.throwIfAborted();
    await assertFetchUrlAllowed(target, options.allowList);
    const response = await client.fetch(target, {
      signal,
      timeout: options.timeoutMs,
      ...(options.accept ? { headers: { accept: options.accept } } : {}),
    });
    const location = response.headers.get("location");
    if ([301, 302, 303, 307, 308].includes(response.status) && location) {
      await response.body.cancel();
      if (redirects === MAX_REDIRECTS) throw new Error("Web request exceeded its redirect limit");
      target = new URL(location, target).href;
      continue;
    }
    if (response.status < 200 || response.status >= 300) {
      await response.body.cancel();
      throw new Error(`Web request failed with HTTP ${response.status}`);
    }
    if (Number(response.headers.get("content-length")) > maxBytes) {
      await response.body.cancel();
      throw new RangeError(`Web response exceeds ${maxBytes} bytes`);
    }
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let length = 0;
    try {
      for (;;) {
        signal.throwIfAborted();
        const chunk = await reader.read();
        if (chunk.done) break;
        length += chunk.value.byteLength;
        if (length > maxBytes) throw new RangeError(`Web response exceeds ${maxBytes} bytes`);
        chunks.push(chunk.value);
      }
      signal.throwIfAborted();
    } catch (error) {
      await reader.cancel().catch(() => undefined);
      throw error;
    } finally {
      reader.releaseLock();
    }
    return {
      url: response.url || target,
      statusCode: response.status,
      contentType: response.headers.get("content-type") ?? undefined,
      body: Buffer.concat(chunks, length),
    };
  }
  throw new Error("Web request exceeded its redirect limit");
}
