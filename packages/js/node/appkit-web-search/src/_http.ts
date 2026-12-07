import { once } from "node:events";
import { Readable } from "node:stream";
import { gotScraping, type GotOptionsInit, type Response as GotResponse } from "got-scraping";
import { HeaderGenerator } from "header-generator";
import { assertFetchUrlAllowed, type ResolveAddresses } from "./_fetch-url.ts";
import type { UrlAllowList } from "./allowlist.ts";

export const BROWSER_PROFILE = "chrome";
const MAX_REDIRECTS = 10;
const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;

type BrowserResponse = Pick<Response, "status" | "headers" | "url"> & {
  body: NonNullable<Response["body"]>;
};
type BrowserRequestOptions = Pick<GotOptionsInit, "signal" | "timeout" | "headers"> &
  Required<Pick<GotOptionsInit, "dnsLookup">>;

/** Use portable Chrome headers with one DNS-pinned HTTP/1.1 connection per request. */
export async function createBrowserHttp(stream: typeof gotScraping.stream = gotScraping.stream) {
  const headerGenerator = new HeaderGenerator({
    browsers: [{ name: BROWSER_PROFILE }],
    devices: ["desktop"],
    httpVersion: "1",
  });
  return {
    async fetch(url: string, options: BrowserRequestOptions): Promise<BrowserResponse> {
      const request = stream({
        url,
        http2: false,
        useHeaderGenerator: false,
        followRedirect: false,
        throwHttpErrors: false,
        retry: { limit: 0 },
        https: { rejectUnauthorized: true },
        dnsLookup: options.dnsLookup,
        dnsCache: false,
        agent: { http: false, https: false },
        timeout: options.timeout,
        headers: { ...headerGenerator.getHeaders(), ...options.headers },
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

export const browserHttp = createBrowserHttp();

/** Policy applied to every public-web GET, including each redirect and streamed body. */
export interface PublicWebReadOptions {
  allowList: UrlAllowList;
  timeoutMs: number;
  signal?: AbortSignal;
  maxBytes?: number;
  accept?: string;
  /** Resolve addresses once for validation and connection pinning. */
  resolve?: ResolveAddresses;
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
    const resolutionComplete = new AbortController();
    let addresses: Awaited<ReturnType<typeof assertFetchUrlAllowed>>;
    try {
      addresses = await Promise.race([
        once(signal, "abort", { signal: resolutionComplete.signal }).then(() => {
          throw signal.reason;
        }),
        assertFetchUrlAllowed(target, options.allowList, options.resolve),
      ]);
    } finally {
      resolutionComplete.abort();
    }
    signal.throwIfAborted();
    const hostname = new URL(target).hostname.replace(/^\[|\]$/g, "");
    const response = await client.fetch(target, {
      signal,
      timeout: { request: options.timeoutMs },
      dnsLookup(lookupHostname, lookupOptions, callback) {
        if (signal.aborted) {
          callback(signal.reason, "");
          return;
        }
        const matches = addresses.filter(
          ({ family }) => !lookupOptions.family || family === lookupOptions.family,
        );
        const first = matches[0];
        if (lookupHostname !== hostname || !first) {
          callback(new Error("No validated public address for the requested hostname"), "");
        } else if (lookupOptions.all) {
          callback(null, matches);
        } else {
          callback(null, first.address, first.family);
        }
      },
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
