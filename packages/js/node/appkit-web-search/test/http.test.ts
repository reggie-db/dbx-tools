import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import { describe, it } from "node:test";
import { createServer as createTlsServer } from "node:tls";
import { gotScraping, type GotOptionsInit } from "got-scraping";
import { BROWSER_PROFILE, browserHttp, createBrowserHttp, readPublicWeb } from "../src/_http.ts";
import { toUrlAllowList } from "../src/allowlist.ts";
import {
  runWebAssetPageFetch,
  runWebFetch,
  runWebFontFetch,
  runWebImageFetch,
} from "../src/fetch.ts";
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
  it("uses one browser transport for pages, expanded markup, images, fonts, and fallback search", async () => {
    const client = await browserHttp;
    const original = client.fetch;
    const targets: string[] = [];
    client.fetch = async (url, init) => {
      targets.push(url);
      assert.ok(init.signal);
      const image = url.endsWith(".ico");
      const font = url.endsWith(".woff2");
      const response = new Response(
        image
          ? new Uint8Array([0, 0, 1, 0])
          : font
            ? new TextEncoder().encode("wOF2font")
            : "<title>Brand</title>",
        {
          headers: {
            "content-type": image ? "images/x-icon" : font ? "font/woff2" : "text/html",
          },
        },
      );
      return { url, status: 200, headers: response.headers, body: response.body! };
    };
    try {
      const runtime = createWebSearchRuntime({ allowedUrls: ["1.1.1.1"] });
      await runWebFetch({ url: "https://1.1.1.1/page", format: "text" }, runtime);
      await runWebAssetPageFetch({ url: "https://1.1.1.1/assets" }, runtime);
      const image = await runWebImageFetch({ url: "https://1.1.1.1/favicon.ico" }, runtime);
      assert.equal(image.contentType, "image/x-icon");
      assert.deepEqual([...image.data], [0, 0, 1, 0]);
      const font = await runWebFontFetch({ url: "https://1.1.1.1/brand.woff2" }, runtime);
      assert.equal(font.contentType, "font/woff2");
      assert.equal(new TextDecoder().decode(font.data), "wOF2font");
      await runScrapeSearch({ query: "brand" }, runtime);
      assert.equal(targets.length, 5);
      assert.deepEqual(targets.slice(0, 4), [
        "https://1.1.1.1/page",
        "https://1.1.1.1/assets",
        "https://1.1.1.1/favicon.ico",
        "https://1.1.1.1/brand.woff2",
      ]);
      assert.equal(new URL(targets[4]!).hostname, "html.duckduckgo.com");
    } finally {
      client.fetch = original;
    }
  });

  it("pins the validated DNS answers without secondary resolution or an ALPN probe", async () => {
    let resolutions = 0;
    let requests = 0;
    const client = await createBrowserHttp(
      gotScraping.extend({
        hooks: {
          beforeRequest: [
            async (request) => {
              requests += 1;
              assert.equal(request.context.useHeaderGenerator, false);
              assert.equal(request.http2, false);
              assert.equal(request.followRedirect, false);
              assert.equal(request.dnsCache, undefined);
              assert.equal(request.https.rejectUnauthorized, true);
              assert.equal(request.cookieJar, undefined);
              assert.match(String(request.headers["user-agent"]), /Chrome\//);
              assert.ok(request.url);
              assert.equal(request.url.hostname, "rebind.invalid");
              const native = request.createNativeRequestOptions();
              assert.equal(native.hostname, undefined);
              assert.equal(native.servername, undefined);
              assert.equal(native.rejectUnauthorized, true);
              assert.equal(native.lookup, request.dnsLookup);
              assert.ok(native.lookup);
              for (const all of [true, false]) {
                const resolved = await new Promise((resolve, reject) => {
                  native.lookup!("rebind.invalid", { all }, (error, address, family) => {
                    if (error) reject(error);
                    else resolve(all ? address : { address, family });
                  });
                });
                assert.deepEqual(
                  resolved,
                  all
                    ? [{ address: "93.184.216.34", family: 4 }]
                    : { address: "93.184.216.34", family: 4 },
                );
              }
              const body = Buffer.from("pinned response");
              return Object.assign(Readable.from([body]), {
                body,
                statusCode: 200,
                headers: {},
                url: request.url.href,
                complete: false,
              });
            },
          ],
        },
      }).stream,
    );
    const response = await readPublicWeb(
      "https://rebind.invalid/",
      {
        ...options,
        resolve: async () => [
          {
            address: ++resolutions === 1 ? "93.184.216.34" : "127.0.0.1",
            family: 4,
          },
        ],
      },
      client,
    );
    assert.equal(response.body.toString(), "pinned response");
    assert.equal(resolutions, 1);
    assert.equal(requests, 1);
    assert.equal(BROWSER_PROFILE, "chrome");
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

  it("retains the original Host while using the transport DNS hook and Chrome headers", async () => {
    let userAgent: string | undefined;
    let host: string | undefined;
    let lookups = 0;
    const server = createServer((request, response) => {
      userAgent = request.headers["user-agent"];
      host = request.headers.host;
      response.end("portable transport");
    });
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const client = await createBrowserHttp();
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const response = await client.fetch(`http://portable.invalid:${address.port}`, {
        timeout: { request: 10_000 },
        dnsLookup(_hostname, init, callback) {
          lookups += 1;
          if (init.all) callback(null, [{ address: "127.0.0.1", family: 4 }]);
          else callback(null, "127.0.0.1", 4);
        },
      });
      assert.equal(await new Response(response.body).text(), "portable transport");
      assert.match(userAgent ?? "", /Chrome\//);
      assert.equal(host, `portable.invalid:${address.port}`);
      assert.equal(lookups, 1);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it("aborts an active transport response stream", async () => {
    const server = createServer((_request, response) => response.flushHeaders());
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const controller = new AbortController();
      const client = await createBrowserHttp();
      const response = await client.fetch(`http://127.0.0.1:${address.port}`, {
        signal: controller.signal,
        dnsLookup() {
          throw new Error("An IP literal must not be resolved");
        },
      });
      const reading = new Response(response.body).text();
      controller.abort(new Error("Cancelled during response"));
      await assert.rejects(reading);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  });

  it("preserves TLS SNI when its connection uses a pinned address", async () => {
    let servername: string | undefined;
    const server = createTlsServer({
      SNICallback(hostname, callback) {
        servername = hostname;
        callback(new Error("Stop after observing SNI"));
      },
    });
    server.on("tlsClientError", () => undefined);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const client = await createBrowserHttp();
      await assert.rejects(
        client.fetch(`https://portable.invalid:${address.port}`, {
          timeout: { request: 10_000 },
          dnsLookup(_hostname, init, callback) {
            if (init.all) callback(null, [{ address: "127.0.0.1", family: 4 }]);
            else callback(null, "127.0.0.1", 4);
          },
        }),
      );
      assert.equal(servername, "portable.invalid");
    } finally {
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

  it("rejects rebinding on a same-host redirect before another connection", async () => {
    const { client, requests } = scriptedTransport([
      new Response(null, { status: 302, headers: { location: "/private" } }),
    ]);
    let resolutions = 0;
    await assert.rejects(
      readPublicWeb(
        "https://rebind.invalid/",
        {
          ...options,
          resolve: async () => [
            {
              address: ++resolutions === 1 ? "93.184.216.34" : "127.0.0.1",
              family: 4,
            },
          ],
        },
        client,
      ),
      /public addresses/,
    );
    assert.equal(resolutions, 2);
    assert.equal(requests.length, 1);
  });

  it("rejects mixed public and private DNS answers before transport", async () => {
    const { client, requests } = scriptedTransport([]);
    await assert.rejects(
      readPublicWeb(
        "https://mixed.invalid/",
        {
          ...options,
          resolve: async () => [
            { address: "93.184.216.34", family: 4 },
            { address: "::1", family: 6 },
          ],
        },
        client,
      ),
      /public addresses/,
    );
    assert.equal(requests.length, 0);
  });

  it("pins public IPv6 DNS answers and rejects an unexpected hostname or address family", async () => {
    let lookup: GotOptionsInit["dnsLookup"];
    const { client } = scriptedTransport([new Response("ipv6")]);
    const fetch = client.fetch;
    client.fetch = async (url, init) => {
      lookup = init.dnsLookup;
      return fetch(url, init);
    };
    await readPublicWeb(
      "https://ipv6.invalid/",
      {
        ...options,
        resolve: async () => [{ address: "2606:4700:4700::1111", family: 6 }],
      },
      client,
    );
    assert.ok(lookup);
    lookup("ipv6.invalid", { family: 6 }, (error, address, family) => {
      assert.equal(error, null);
      assert.equal(address, "2606:4700:4700::1111");
      assert.equal(family, 6);
    });
    for (const [hostname, family] of [
      ["other.invalid", 6],
      ["ipv6.invalid", 4],
    ] as const) {
      lookup(hostname, { family }, (error) => {
        assert.match(error?.message ?? "", /validated public address/);
      });
    }
  });

  it("cancels while DNS resolution is pending without issuing a request", async () => {
    const { client, requests } = scriptedTransport([]);
    const controller = new AbortController();
    const pending = readPublicWeb(
      "https://pending.invalid/",
      {
        ...options,
        signal: controller.signal,
        resolve: () => new Promise(() => controller.abort(new Error("Cancelled during DNS"))),
      },
      client,
    );
    await assert.rejects(pending, /Cancelled during DNS/);
    assert.equal(requests.length, 0);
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
