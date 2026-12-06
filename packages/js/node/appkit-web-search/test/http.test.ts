import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { describe, it } from "node:test";
import { BROWSER_PROFILE, browserHttp, createBrowserHttp, readPublicWeb } from "../src/_http.ts";
import { toUrlAllowList } from "../src/allowlist.ts";
import { runWebAssetPageFetch, runWebFetch, runWebImageFetch } from "../src/fetch.ts";
import { createWebSearchRuntime } from "../src/runtime.ts";
import { runScrapeSearch } from "../src/scrape.ts";

const options = { allowList: toUrlAllowList([]), timeoutMs: 10_000 };

function scriptedTransport(responses: Response[]) {
  const requests: { url: string; signal?: AbortSignal }[] = [];
  const client: Awaited<ReturnType<typeof createBrowserHttp>> = {
    async fetch(url, init) {
      requests.push({ url, signal: init.signal });
      const response = responses.shift();
      if (!response) throw new Error("Unexpected request");
      return {
        url,
        status: response.status,
        headers: response.headers,
        body:
          response.body ??
          new ReadableStream({
            start(controller) {
              controller.close();
            },
          }),
      };
    },
  };
  return { client, requests };
}

describe("browser HTTP transport", () => {
  it("uses browser impersonation for pages, expanded markup, images, and fallback search", async () => {
    const client = await browserHttp;
    const original = client.fetch;
    const targets: string[] = [];
    client.fetch = async (url, init) => {
      targets.push(url);
      assert.ok(init.signal);
      const image = url.endsWith(".ico");
      const response = new Response(image ? new Uint8Array([0, 0, 1, 0]) : "<title>Brand</title>", {
        headers: { "content-type": image ? "images/x-icon" : "text/html" },
      });
      return { url, status: 200, headers: response.headers, body: response.body! };
    };
    try {
      const runtime = createWebSearchRuntime({ allowedUrls: ["1.1.1.1"] });
      await runWebFetch({ url: "https://1.1.1.1/page", format: "text" }, runtime);
      await runWebAssetPageFetch({ url: "https://1.1.1.1/assets" }, runtime);
      const image = await runWebImageFetch({ url: "https://1.1.1.1/favicon.ico" }, runtime);
      assert.equal(image.contentType, "image/x-icon");
      assert.deepEqual([...image.data], [0, 0, 1, 0]);
      await runScrapeSearch({ query: "brand" }, runtime);
      assert.equal(targets.length, 4);
      assert.deepEqual(targets.slice(0, 3), [
        "https://1.1.1.1/page",
        "https://1.1.1.1/assets",
        "https://1.1.1.1/favicon.ico",
      ]);
      assert.equal(new URL(targets[3]!).hostname, "html.duckduckgo.com");
    } finally {
      client.fetch = original;
    }
  });

  it("configures native Chrome impersonation without automatic redirects or shared cookies", async () => {
    let configuration: unknown;
    class Impit {
      constructor(init: unknown) {
        configuration = init;
      }
    }
    await createBrowserHttp(async () => ({ Impit }) as unknown as typeof import("impit"));
    assert.equal(BROWSER_PROFILE, "chrome");
    assert.deepEqual(configuration, { browser: "chrome", followRedirects: false });
  });

  it("does not accept HTTP 200 bot challenges as source evidence", async () => {
    const client = await browserHttp;
    const original = client.fetch;
    client.fetch = async (url) => {
      const response = new Response("<title>Just a moment...</title><p>Checking your browser</p>");
      return { url, status: 200, headers: response.headers, body: response.body! };
    };
    try {
      await assert.rejects(runWebFetch({ url: "https://1.1.1.1/" }, createWebSearchRuntime()));
    } finally {
      client.fetch = original;
    }
  });

  it("retains Chrome request headers when native impersonation cannot load", async () => {
    let userAgent: string | undefined;
    const server = createServer((request, response) => {
      userAgent = request.headers["user-agent"];
      response.end("portable transport");
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const client = await createBrowserHttp(async () => {
        throw new Error("No native binary");
      });
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const response = await client.fetch(`http://127.0.0.1:${address.port}`, { timeout: 10_000 });
      assert.equal(await new Response(response.body).text(), "portable transport");
      assert.match(userAgent ?? "", /Chrome\//);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it("follows relative redirects through the same transport", async () => {
    const { client, requests } = scriptedTransport([
      new Response(null, { status: 302, headers: { location: "/page" } }),
      new Response("brand page", { headers: { "content-type": "text/html" } }),
    ]);
    const result = await readPublicWeb("https://1.1.1.1/", options, client);
    assert.deepEqual(
      requests.map(({ url }) => url),
      ["https://1.1.1.1/", "https://1.1.1.1/page"],
    );
    assert.equal(result.body.toString(), "brand page");
    assert.equal(requests[0]?.signal, requests[1]?.signal);
  });

  for (const location of [
    "http://1.1.1.1/",
    "https://127.0.0.1/",
    "https://user:secret@1.1.1.1/",
  ]) {
    it(`rejects unsafe redirects before requesting ${location}`, async () => {
      const { client, requests } = scriptedTransport([
        new Response(null, { status: 302, headers: { location } }),
      ]);
      await assert.rejects(readPublicWeb("https://1.1.1.1/", options, client));
      assert.equal(requests.length, 1);
    });
  }

  it("rechecks the allowlist before a redirect", async () => {
    const { client, requests } = scriptedTransport([
      new Response(null, { status: 302, headers: { location: "https://8.8.8.8/" } }),
    ]);
    await assert.rejects(
      readPublicWeb(
        "https://1.1.1.1/",
        { ...options, allowList: toUrlAllowList(["1.1.1.1"]) },
        client,
      ),
      /allow-list/,
    );
    assert.equal(requests.length, 1);
  });

  it("does not treat an HTTP failure page as brand evidence", async () => {
    const { client } = scriptedTransport([new Response("Access denied", { status: 403 })]);
    await assert.rejects(readPublicWeb("https://1.1.1.1/", options, client), /HTTP 403/);
  });

  it("bounds unadvertised response bodies while streaming", async () => {
    const { client } = scriptedTransport([new Response("a response that exceeds the cap")]);
    await assert.rejects(
      readPublicWeb("https://1.1.1.1/", { ...options, maxBytes: 3 }, client),
      /exceeds 3 bytes/,
    );
  });

  it("preserves cancellation without issuing a request", async () => {
    const { client, requests } = scriptedTransport([]);
    const controller = new AbortController();
    controller.abort(new Error("Cancelled by user"));
    await assert.rejects(
      readPublicWeb("https://1.1.1.1/", { ...options, signal: controller.signal }, client),
      /Cancelled by user/,
    );
    assert.equal(requests.length, 0);
  });
});
