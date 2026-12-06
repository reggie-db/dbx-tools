/**
 * Last-resort scraping fallback for `web_search`, used ONLY when the
 * workspace has no Databricks web-search-capable model deployed (no GPT /
 * Gemini serving endpoint). The native Databricks web-search tool is always
 * preferred (see `search.ts`); this exists so the tool still returns useful
 * results in an environment that can't run it, rather than erroring on every
 * call.
 *
 * It queries DuckDuckGo's no-JS HTML endpoint through the same browser-
 * impersonating transport as page and image reads, via a GET with the
 * query in the query string - a POST to the same endpoint trips DDG's bot
 * challenge (HTTP 202), while the GET returns normal result markup. It then
 * parses the result anchors + snippets. Unlike the native tool there is no
 * model synthesizing an answer, so `answer` is a short lead-in over the top
 * snippets and the substance rides in `citations` - the calling agent reads
 * those and writes its own answer.
 *
 * @module
 */

import { log } from "@dbx-tools/shared-core";
import { load } from "cheerio";
import { BROWSER_PROFILE, readPublicWeb } from "./_http.ts";
import { toUrlAllowList } from "./allowlist.ts";
import { scrapeSearchExecuteDefaults, toCallSettings } from "./defaults.ts";
import { htmlFragmentToText } from "./html-text.ts";
import { executeRead, toWebSearchRuntime, type WebSearchRuntimeInput } from "./runtime.ts";
import type { WebSearchCitation, WebSearchRequest, WebSearchResult } from "./schema.ts";

const logger = log.logger("web-search/scrape");

/** DuckDuckGo's no-JS HTML results endpoint (queried via GET). */
const DDG_HTML_URL = "https://html.duckduckgo.com/html/";

/**
 * DDG wraps result URLs in a redirect (`//duckduckgo.com/l/?uddg=<encoded>`).
 * Unwrap to the real destination; leave already-absolute URLs untouched.
 */
function unwrapDdgUrl(href: string): string {
  try {
    const u = new URL(href, "https://duckduckgo.com");
    const target = u.searchParams.get("uddg");
    if (target) return decodeURIComponent(target);
    return u.protocol === "http:" || u.protocol === "https:" ? u.toString() : href;
  } catch {
    return href;
  }
}

/** Parse DDG HTML result blocks into citations (title, url, snippet). */
export function parseDdgHtml(html: string): WebSearchCitation[] {
  const $ = load(html);
  const citations: WebSearchCitation[] = [];
  $("a.result__a").each((_index, element) => {
    const anchor = $(element);
    const url = unwrapDdgUrl(anchor.attr("href") ?? "");
    const title = htmlFragmentToText(anchor.html() ?? "");
    if (!url || !title) return;
    const snippetElement = anchor.closest(".result").find(".result__snippet").first();
    const snippet = htmlFragmentToText(snippetElement.html() ?? "");
    citations.push({ url, title, ...(snippet ? { snippet } : {}) });
  });
  return citations;
}

/**
 * Run a scraping search over DuckDuckGo. Returns the same
 * {@link WebSearchResult} shape as the native path, with `model` set to
 * `"scrape:duckduckgo"` so callers can tell how the result was produced.
 * Citations are filtered through the configured URL allow-list. `signal`
 * cancels the in-flight request.
 */
export async function runScrapeSearch(
  request: WebSearchRequest,
  runtimeOrConfig: WebSearchRuntimeInput,
  signal?: AbortSignal,
): Promise<WebSearchResult> {
  const runtime = toWebSearchRuntime(runtimeOrConfig);
  const { config } = runtime;
  const page = await executeRead(
    runtime,
    "scrape-search",
    toCallSettings(scrapeSearchExecuteDefaults, config.timeoutMs, [
      "web-search",
      "scrape",
      BROWSER_PROFILE,
      request.query,
    ]),
    async (executeSignal): Promise<{ body: string; statusCode: number }> => {
      const response = await readPublicWeb(
        `${DDG_HTML_URL}?q=${encodeURIComponent(request.query)}`,
        { allowList: toUrlAllowList([]), timeoutMs: config.timeoutMs, signal: executeSignal },
      );
      return {
        body: response.body.toString("utf8"),
        statusCode: response.statusCode,
      };
    },
    signal,
  );
  const all = parseDdgHtml(page.body);
  const permitted = all.filter((c) => config.allowList.allows(c.url));
  const citations = permitted.slice(0, config.maxCitations);
  const answer =
    citations.length > 0
      ? `Web results for "${request.query}" (no Databricks web-search model is deployed in this workspace, so these are unsynthesized search results - read the citations):\n\n` +
        citations
          .map((c, n) => `${n + 1}. ${c.title}${c.snippet ? ` - ${c.snippet}` : ""} (${c.url})`)
          .join("\n")
      : `No web results found for "${request.query}".`;
  logger.debug("scraped", {
    query: request.query,
    found: all.length,
    returned: citations.length,
    status: page.statusCode,
  });
  return { query: request.query, answer, citations, model: "scrape:duckduckgo" };
}
