import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, it } from "node:test";
import {
  BrandGenerationProgressEventSchema,
  type BrandGenerationProgressEvent,
} from "@dbx-tools/shared-generator";
import sharp from "sharp";
import {
  generateBrandPackage,
  synthesizeBrandPackage,
  type BrandSynthesisInput,
} from "../src/generate.ts";
import type { BrandResearch, BrandResearchClient } from "../src/research.ts";
import type { GeneratedBrandProfile } from "../src/schema.ts";

const artwork = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="800"><rect width="1600" height="800" fill="red"/></svg>',
);

const unavailableClient: BrandResearchClient = {
  async search() {
    throw new Error("Unexpected search");
  },
  async fetch() {
    throw new Error("Unexpected fetch");
  },
  async fetchAssetPage() {
    throw new Error("Unexpected asset fetch");
  },
  async fetchImage() {
    throw new Error("Unexpected image fetch");
  },
};

const profile: GeneratedBrandProfile = {
  name: "Acme",
  shortName: "Acme",
  tagline: "Tools for careful builders.",
  description: "Acme makes tools for application engineering teams.",
  colors: {
    primary: "#102A43",
    primaryHover: "#0B5CAD",
    accent: "#00A972",
    foreground: "#102A43",
    background: "#FFFFFF",
    surface: "#F5F7FA",
    muted: "#52667A",
    border: "#D8E0E8",
  },
  typography: {
    display: "'Acme Display', Georgia, serif",
    sans: "'Inter', ui-sans-serif, system-ui, sans-serif",
    mono: "'IBM Plex Mono', ui-monospace, monospace",
    webFont: {
      family: "Inter",
      url: "https://acme.example/fonts/inter.woff2",
      format: "woff2",
    },
  },
  voice: {
    lexicon: ["Acme"],
    audience: ["application engineers", "platform teams"],
    tone: ["direct", "technical"],
    principles: ["Lead with the result.", "Use specific technical language."],
    avoid: ["unsupported claims", "vague jargon"],
  },
  links: {
    website: "https://acme.example/",
    repository: "https://github.com/example/invented",
    documentation: "https://acme.example/docs",
  },
};

// Genuine SIL OFL 1.1 DM Sans bytes from @fontsource/dm-sans.
const dmSansBytes = new Uint8Array(
  await readFile(
    path.join(
      path.dirname(createRequire(import.meta.url).resolve("@fontsource/dm-sans/package.json")),
      "files",
      "dm-sans-latin-400-normal.woff2",
    ),
  ),
);

describe("brand package generation", () => {
  for (const failedStage of ["search", "synthesize"] as const) {
    it(`emits a failed ${failedStage} stage before rejecting generation`, async () => {
      const progress: BrandGenerationProgressEvent[] = [];
      const client: BrandResearchClient = {
        async search(request) {
          const mobile = request.query.startsWith("site:");
          if (!mobile && failedStage === "search") throw new Error("Search unavailable");
          return {
            query: request.query,
            answer: "Acme brand",
            model: "test-model",
            citations: mobile ? [] : [{ url: "https://acme.example/" }],
          };
        },
        async fetch(request) {
          return {
            url: request.url,
            status: 200,
            contentType: "text/html",
            content: "Acme",
            truncated: false,
          };
        },
        async fetchAssetPage(request) {
          return this.fetch(request);
        },
        async fetchImage() {
          throw new Error("No app images expected");
        },
      };
      await assert.rejects(
        generateBrandPackage(
          { name: "Acme" },
          {
            client,
            onProgress: (event) => {
              progress.push(BrandGenerationProgressEventSchema.parse(event));
            },
            synthesize: async () => {
              throw new Error("Synthesis unavailable");
            },
          },
        ),
        failedStage === "search" ? /no public HTTPS sources/ : /unavailable/,
      );
      assert.ok(progress.some(({ stage, status }) => stage === failedStage && status === "error"));
      assert.ok(
        !progress.some(({ stage, status }) => stage === failedStage && status === "complete"),
      );
    });
  }

  for (const failure of ["search", "source", "mobile", "image", "artwork"] as const) {
    it(`completes with a warning when optional ${failure} research fails`, async () => {
      const progress: BrandGenerationProgressEvent[] = [];
      const client: BrandResearchClient = {
        async search(request) {
          const mobile = request.query.startsWith("site:");
          if ((!mobile && failure === "search") || (mobile && failure === "mobile")) {
            throw new Error("Search unavailable");
          }
          return {
            query: request.query,
            answer: "Acme builds tools for application engineers.",
            model: "test-model",
            citations: mobile
              ? [{ url: "https://apps.apple.com/us/app/acme/id123" }]
              : [{ url: "https://acme.example/docs" }],
          };
        },
        async fetch(request) {
          if (failure === "source" && request.url.includes("/docs")) {
            throw new Error("Page unavailable");
          }
          return {
            url: request.url,
            status: 200,
            contentType: "text/html",
            content: `Acme source. Font: ${profile.typography.webFont?.url}`,
            truncated: false,
          };
        },
        async fetchAssetPage(request) {
          if (failure === "artwork") throw new Error("Artwork unavailable");
          return {
            url: request.url,
            status: 200,
            contentType: "text/html",
            content:
              '<meta property="og:title" content="Acme on the App Store"><meta property="og:image" content="https://cdn.example/ios.png">',
            truncated: false,
          };
        },
        async fetchImage(request) {
          if (failure === "image") throw new Error("Image unavailable");
          return { url: request.url, contentType: "image/png", data: new Uint8Array([1]) };
        },
      };
      const result = await generateBrandPackage(
        { name: "Acme", website: "https://acme.example/" },
        {
          client,
          synthesize: async () => profile,
          generateArtwork: async () => undefined,
          onProgress: (event) => {
            progress.push(event);
          },
        },
      );
      assert.equal(result.brand.name, "Acme");
      assert.equal(result.brand.typography.display, profile.typography.display);
      assert.deepEqual(result.brand.voice.lexicon, profile.voice.lexicon);
      assert.deepEqual(result.brand.typography.webFont, profile.typography.webFont);
      if (failure === "artwork") {
        assert.match(result.brand.assets.icon.light, /^data:image\/png;base64,/);
        const metadata = await sharp(
          Buffer.from(result.brand.assets.icon.light.split(",")[1]!, "base64"),
        ).metadata();
        assert.equal(metadata.width, 256);
        assert.equal(metadata.height, 256);
        assert.equal(metadata.hasAlpha, true);
      }
      assert.ok(progress.some(({ status }) => status === "warning"));
      assert.ok(!progress.some(({ status }) => status === "error"));
      assert.equal(progress.at(-1)?.status, "complete");
    });
  }

  it("embeds a verified custom web font in the portable brand JSON", async () => {
    const fontBytes = dmSansBytes;
    const fontProfile = {
      ...profile,
      typography: {
        ...profile.typography,
        sans: "'DM Sans', ui-sans-serif, system-ui, sans-serif",
        webFont: {
          family: "DM Sans",
          url: "https://acme.example/fonts/dm-sans.woff2",
          format: "woff2" as const,
        },
      },
    };
    const generated = await generateBrandPackage(
      { name: "Acme", website: "https://acme.example/" },
      {
        client: {
          async search(request) {
            return {
              query: request.query,
              answer: "Acme uses Inter.",
              model: "test-model",
              citations: request.query.startsWith("site:")
                ? []
                : [{ url: "https://acme.example/" }],
            };
          },
          async fetch(request) {
            return {
              url: request.url,
              status: 200,
              contentType: "text/html",
              content: "Acme source.",
              truncated: false,
            };
          },
          async fetchAssetPage(request) {
            return {
              url: request.url,
              status: 200,
              contentType: "text/html",
              content: "<html><body>Acme</body></html>",
              truncated: false,
            };
          },
          async fetchImage() {
            throw new Error("No image expected");
          },
          async fetchFont(request) {
            assert.equal(request.url, fontProfile.typography.webFont.url);
            return {
              url: request.url,
              contentType: "font/woff2",
              data: fontBytes,
            };
          },
        },
        synthesize: async () => fontProfile,
        generateArtwork: async () => undefined,
        embedFonts: true,
      },
    );

    const webFont = generated.brand.typography.webFont;
    assert.equal(webFont?.family, "DM Sans");
    assert.equal(webFont?.format, "woff2");
    assert.match(webFont?.url ?? "", /^data:font\/woff2;base64,/);
    assert.deepEqual(
      Buffer.from(webFont!.url.slice(webFont!.url.indexOf(",") + 1), "base64"),
      Buffer.from(fontBytes),
    );
  });

  it("does not embed signature-valid bytes that fail decoding", async () => {
    const progress: string[] = [];
    const generated = await synthesizeBrandPackage(
      { name: "Acme", website: "https://acme.example/" },
      {
        answer: `Acme uses Inter from ${profile.typography.webFont?.url}`,
        model: "test-model",
        sources: [{ url: "https://acme.example/", fetched: true, content: "Acme" }],
        officialPageUrl: "https://acme.example/",
        visualReferences: [],
      },
      {
        client: {
          ...unavailableClient,
          async fetchFont(request) {
            return {
              url: request.url,
              contentType: "font/woff2",
              data: new Uint8Array(Buffer.concat([Buffer.from("wOF2"), Buffer.alloc(32, 1)])),
            };
          },
        },
        synthesize: async () => profile,
        generateArtwork: async () => undefined,
        embedFonts: true,
        onProgress: (event) => void progress.push(event.message),
      },
    );
    // The evidenced remote URL is kept; the corrupt bytes are never embedded.
    assert.deepEqual(generated.brand.typography.webFont, profile.typography.webFont);
    assert.ok(progress.includes("Could not embed Inter; keeping its verified web font URL"));
  });

  it("recovers and embeds a first-party font omitted by structured synthesis", async () => {
    const fontBytes = dmSansBytes;
    const fontUrl = "https://www.acme.example/fonts/dm-sans/DMSans-Regular.woff2";
    const generated = await generateBrandPackage(
      { name: "Acme", website: "https://www.acme.example/" },
      {
        client: {
          async search(request) {
            const mobile = request.query.startsWith("site:");
            return {
              query: request.query,
              answer: mobile ? "No matching app." : `Acme uses DM Sans from ${fontUrl}`,
              model: "test-model",
              citations: mobile ? [] : [{ url: "https://www.acme.example/" }],
            };
          },
          async fetch(request) {
            return {
              url: request.url,
              status: 200,
              contentType: "text/html",
              content: "Acme source.",
              truncated: false,
            };
          },
          async fetchAssetPage(request) {
            return {
              url: request.url,
              status: 200,
              contentType: "text/html",
              content: "<html><body>Acme</body></html>",
              truncated: false,
            };
          },
          async fetchImage() {
            throw new Error("No image expected");
          },
          async fetchFont(request) {
            assert.equal(request.url, fontUrl);
            return { url: request.url, contentType: "font/woff2", data: fontBytes };
          },
        },
        synthesize: async () => ({
          ...profile,
          typography: {
            sans: '"DM Sans", "DMSans", Arial, sans-serif',
            mono: profile.typography.mono,
          },
          links: { website: "https://www.acme.example/" },
        }),
        generateArtwork: async () => undefined,
        embedFonts: true,
      },
    );

    assert.equal(generated.brand.typography.webFont?.family, "DM Sans");
    assert.equal(generated.brand.typography.webFont?.format, "woff2");
    assert.match(generated.brand.typography.webFont?.url ?? "", /^data:font\/woff2;base64,/);
  });

  it("compares official and mobile candidates before promoting the selected icon", async () => {
    const officialSource = await sharp({
      create: { width: 32, height: 32, channels: 4, background: "#ff0000" },
    })
      .png()
      .toBuffer();
    const mobileSource = await sharp({
      create: { width: 512, height: 512, channels: 4, background: "#0000ff" },
    })
      .png()
      .toBuffer();
    const officialDataUrl = `data:image/png;base64,${officialSource.toString("base64")}`;
    const research: BrandResearch = {
      answer: "Acme brand evidence.",
      model: "test-model",
      sources: [
        {
          url: "https://acme.example/",
          fetched: true,
          content: `Acme ${profile.typography.webFont?.url}`,
        },
      ],
      officialPageUrl: "https://acme.example/",
      assets: {
        logo: { light: officialDataUrl },
        icon: { light: officialDataUrl },
        favicon: officialDataUrl,
      },
      officialIcon: {
        url: "https://acme.example/favicon-32.png",
        role: "icon",
        contentType: "image/png",
        data: officialSource,
        sourceWidth: 32,
        sourceHeight: 32,
        sourceHasAlpha: true,
      },
      visualReferences: [
        {
          platform: "ios",
          appName: "Acme",
          pageUrl: "https://apps.apple.com/acme",
          images: [
            {
              url: "https://cdn.example/acme-512.png",
              role: "icon",
              contentType: "image/png",
              data: mobileSource,
              sourceWidth: 512,
              sourceHeight: 512,
              sourceHasAlpha: true,
            },
          ],
        },
      ],
    };

    const generated = await synthesizeBrandPackage(
      { name: "Acme", website: "https://acme.example/" },
      research,
      {
        client: unavailableClient,
        synthesize: async () => profile,
        generateArtwork: async () => undefined,
        selectIcon: async ({ candidates }) => {
          assert.deepEqual(
            candidates.map(({ source, width, height, hasAlpha }) => ({
              source,
              width,
              height,
              hasAlpha,
            })),
            [
              { source: "official", width: 32, height: 32, hasAlpha: true },
              { source: "ios", width: 512, height: 512, hasAlpha: true },
            ],
          );
          const image = candidates[1]?.image;
          return image ? { image, onPrimary: "direct" } : undefined;
        },
      },
    );

    assert.equal(generated.brand.assets.logo.light, officialDataUrl);
    assert.notEqual(generated.brand.assets.icon.light, officialDataUrl);
    assert.deepEqual(generated.brand.assets.icon.availability, {
      light: {
        status: "verified",
        source: research.visualReferences[0]!.images[0]!.url,
        page: research.visualReferences[0]!.pageUrl,
      },
      dark: { status: "absent" },
    });
    assert.equal(generated.brand.assets.icon.dark, undefined);
    const selected = await sharp(
      Buffer.from(generated.brand.assets.icon.light.split(",")[1]!, "base64"),
    )
      .resize(1, 1)
      .raw()
      .toBuffer();
    assert.ok(selected[2]! > selected[0]!);
  });

  for (const outcome of ["reject", "error"] as const) {
    it(`keeps official artwork when icon selection returns ${outcome}`, async () => {
      const officialSource = await sharp({
        create: { width: 64, height: 64, channels: 4, background: "#ff0000" },
      })
        .png()
        .toBuffer();
      const officialDataUrl = `data:image/png;base64,${officialSource.toString("base64")}`;
      const research: BrandResearch = {
        answer: "Acme brand evidence.",
        model: "test-model",
        sources: [
          {
            url: "https://acme.example/",
            fetched: true,
            content: `Acme ${profile.typography.webFont?.url}`,
          },
        ],
        officialPageUrl: "https://acme.example/",
        assets: {
          logo: { light: officialDataUrl },
          icon: { light: officialDataUrl },
          favicon: officialDataUrl,
        },
        officialIcon: {
          url: "https://acme.example/favicon.png",
          role: "icon",
          contentType: "image/png",
          data: officialSource,
          sourceWidth: 64,
          sourceHeight: 64,
        },
        visualReferences: [
          {
            platform: "android",
            appName: "Acme",
            pageUrl: "https://play.google.com/store/apps/details?id=acme",
            images: [
              {
                url: "https://cdn.example/android.png",
                role: "icon",
                contentType: "image/png",
                data: officialSource,
                sourceWidth: 512,
                sourceHeight: 512,
              },
            ],
          },
        ],
      };
      const generated = await synthesizeBrandPackage(
        { name: "Acme", website: "https://acme.example/" },
        research,
        {
          client: unavailableClient,
          synthesize: async () => profile,
          generateArtwork: async () => assert.fail("Verified artwork must not be regenerated"),
          selectIcon: async () => {
            if (outcome === "error") throw new Error("Image understanding unavailable");
            return undefined;
          },
        },
      );

      assert.deepEqual(generated.brand.assets, research.assets);
    });
  }

  it("records generated and placeholder artwork only when sources supplied none", async () => {
    const research: BrandResearch = {
      answer: "Acme brand evidence.",
      model: "test-model",
      sources: [{ url: "https://acme.example/", fetched: true, content: "Acme" }],
      officialPageUrl: "https://acme.example/",
      visualReferences: [],
    };
    const generatedUrl = "data:image/png;base64,AAAA";
    const generated = await synthesizeBrandPackage(
      { name: "Acme", website: "https://acme.example/" },
      research,
      {
        client: unavailableClient,
        synthesize: async () => profile,
        generateArtwork: async () => ({
          logo: { light: generatedUrl },
          icon: { light: generatedUrl, dark: generatedUrl },
          favicon: generatedUrl,
        }),
      },
    );
    assert.deepEqual(generated.brand.assets.logo.availability, {
      light: { status: "generated" },
      dark: { status: "absent" },
    });
    assert.deepEqual(generated.brand.assets.icon.availability, {
      light: { status: "generated" },
      dark: { status: "generated" },
    });

    const derived = await synthesizeBrandPackage(
      { name: "Acme", website: "https://acme.example/" },
      research,
      {
        client: unavailableClient,
        synthesize: async () => profile,
        generateArtwork: async () => undefined,
      },
    );
    for (const asset of [derived.brand.assets.logo, derived.brand.assets.icon]) {
      assert.deepEqual(asset.availability, {
        light: { status: "placeholder" },
        dark: { status: "absent" },
      });
      assert.equal(asset.dark, undefined);
    }
  });

  it("does not synthesize a brand when neither search nor page evidence is available", async () => {
    let synthesized = false;
    const unavailable = async (): Promise<never> => {
      throw new Error("Unavailable");
    };
    await assert.rejects(
      generateBrandPackage(
        { name: "Acme", website: "https://acme.example/" },
        {
          client: {
            search: unavailable,
            fetch: unavailable,
            fetchAssetPage: unavailable,
            fetchImage: unavailable,
          },
          synthesize: async () => {
            synthesized = true;
            return profile;
          },
        },
      ),
      /could not read any evidence/,
    );
    assert.equal(synthesized, false);
  });

  it("searches, fetches, synthesizes, and attaches official page assets", async () => {
    const calls: Array<{ operation: "search" | "fetch"; value: unknown }> = [];
    const client: BrandResearchClient = {
      async search(request, _signal, writeProgress) {
        calls.push({ operation: "search", value: request });
        await writeProgress?.({
          type: "tool_status",
          status: "search",
          message: "Searching official guidelines",
          detail: request.query,
          url: "https://acme.example/brand",
        });
        return {
          query: request.query,
          answer: "Acme serves application engineers with direct technical guidance.",
          model: "databricks-gemini",
          citations: [
            { url: "https://acme.example/docs", title: "Acme documentation" },
            { url: "https://news.example/acme", title: "Acme profile" },
          ],
        };
      },
      async fetch(request) {
        calls.push({ operation: "fetch", value: request });
        if (request.format === "html") {
          return {
            url: request.url,
            status: 200,
            contentType: "text/html",
            content:
              '<html><head><link rel="icon" href="/icon.svg"></head><body><img class="brand-logo" src="/logo.svg"></body></html>',
            truncated: false,
          };
        }
        return {
          url: request.url,
          status: 200,
          contentType: "text/html",
          title: request.url.includes("/docs") ? "Acme documentation" : "Acme",
          content: `Readable source for ${request.url}`,
          truncated: false,
        };
      },
      async fetchAssetPage(request) {
        return this.fetch({ ...request, format: "html" });
      },
      async fetchImage(request) {
        return { url: request.url, contentType: "image/svg+xml", data: artwork };
      },
    };
    let synthesisInput: BrandSynthesisInput | undefined;
    const progress: BrandGenerationProgressEvent[] = [];

    const generated = await generateBrandPackage(
      { name: "Acme", website: "https://acme.example/" },
      {
        client,
        maxSources: 2,
        synthesize: async (input) => {
          synthesisInput = input;
          return profile;
        },
        generateArtwork: async () => undefined,
        onProgress: (event) => {
          progress.push(BrandGenerationProgressEventSchema.parse(event));
        },
      },
    );

    assert.equal(calls.filter(({ operation }) => operation === "search").length, 4);
    // Two sources, the official page's markup, and one first-party page searched for photos.
    assert.equal(calls.filter(({ operation }) => operation === "fetch").length, 4);
    assert.equal(synthesisInput?.research.sources.length, 2);
    assert.ok(synthesisInput?.research.sources.every((source) => source.fetched));
    for (const [source, width, height] of [
      [generated.brand.assets.logo.light, 1200, 600],
      [generated.brand.assets.icon.light, 256, 256],
      [generated.brand.assets.favicon, 64, 64],
    ] as const) {
      assert.match(source, /^data:image\/png;base64,/);
      const metadata = await sharp(Buffer.from(source.split(",")[1]!, "base64")).metadata();
      assert.equal(metadata.width, width);
      assert.equal(metadata.height, height);
      assert.equal(metadata.format, "png");
    }
    assert.deepEqual(generated.brand.assets.logo.availability, {
      light: {
        status: "verified",
        source: "https://acme.example/logo.svg",
        page: "https://acme.example/",
      },
      dark: { status: "absent" },
    });
    assert.equal(generated.brand.assets.icon.availability?.light.status, "verified");
    assert.equal(generated.brand.assets.logo.dark, undefined);
    assert.equal(generated.brand.links.documentation, "https://acme.example/docs");
    assert.equal(generated.brand.typography.webFont, undefined);
    assert.equal(generated.brand.links.repository, undefined);
    assert.equal(generated.sources.length, 2);
    assert.ok(generated.sources.every((source) => source.fetched));
    assert.deepEqual(generated.visualReferences, []);
    assert.equal(progress[0]?.stage, "search");
    assert.ok(progress.some(({ message }) => message.includes("iOS App Store")));
    assert.ok(progress.some(({ message }) => message.includes("Google Play")));
    assert.deepEqual(
      progress
        .filter(({ status }) => status === "complete")
        .map(({ stage }) => stage)
        .sort(),
      ["assets", "fetch", "search", "synthesize", "visuals"],
    );
    const searches = progress.filter(({ message }) => message === "Searching official guidelines");
    assert.deepEqual(
      searches.map(({ stage }) => stage),
      ["search", "visuals", "visuals"],
    );
    assert.ok(searches.every(({ detail, url }) => detail && url === "https://acme.example/brand"));
    assert.ok(
      progress.some(({ stage, url }) => stage === "fetch" && url === "https://acme.example/docs"),
    );
  });

  it("fails when search supplies no fetchable public source", async () => {
    const client: BrandResearchClient = {
      async search(request) {
        return {
          query: request.query,
          answer: "No source",
          model: "scrape:duckduckgo",
          citations: [{ url: "http://private.example", title: "Private" }],
        };
      },
      async fetch() {
        throw new Error("fetch should not run");
      },
      async fetchAssetPage() {
        throw new Error("fetchAssetPage should not run");
      },
      async fetchImage() {
        throw new Error("fetchImage should not run");
      },
    };

    await assert.rejects(
      generateBrandPackage(
        { name: "Unknown" },
        {
          client,
          synthesize: async () => profile,
        },
      ),
      /no public HTTPS sources/,
    );
  });

  it("saves large detailed website photos and leaves out small and flat images", async () => {
    const noise = (width: number, height: number) =>
      sharp({
        create: {
          width,
          height,
          channels: 3,
          background: "#808080",
          noise: { type: "gaussian", mean: 128, sigma: 60 },
        },
      })
        .jpeg()
        .toBuffer();
    const images: Record<string, Buffer> = {
      "/lobby.jpg": await noise(2000, 1000),
      "/thumb.jpg": await noise(400, 300),
      "/banner.jpg": await sharp({
        create: { width: 1600, height: 900, channels: 3, background: "#123456" },
      })
        .jpeg()
        .toBuffer(),
    };
    const html =
      '<img src="/thumb.jpg"><img src="/banner.jpg"><img alt="The new lobby" src="/lobby.jpg">';
    const page = async (request: { url: string }) => ({
      url: request.url,
      status: 200,
      contentType: "text/html",
      content: html,
      truncated: false,
    });
    const generated = await generateBrandPackage(
      { name: "Acme" },
      {
        client: {
          search: async ({ query }) => ({
            query,
            answer: "Acme",
            model: "test",
            citations: query.includes("apps") ? [] : [{ url: "https://acme.example/" }],
          }),
          fetch: page,
          fetchAssetPage: page,
          fetchImage: async ({ url }) => {
            const data = images[new URL(url).pathname];
            if (!data) throw new Error("Not found");
            return { url, contentType: "image/jpeg", data };
          },
        },
        synthesize: async () => profile,
        generateArtwork: async () => undefined,
      },
    );
    assert.deepEqual(
      generated.visualReferences.map(({ images: photos, ...reference }) => ({
        ...reference,
        photos: photos.map(({ dataUrl: _dataUrl, ...photo }) => photo),
      })),
      [
        {
          platform: "web",
          appName: "acme.example",
          pageUrl: "https://acme.example/",
          photos: [
            {
              url: "https://acme.example/lobby.jpg",
              alt: "The new lobby",
              contentType: "image/jpeg",
              width: 1600,
              height: 800,
            },
          ],
        },
      ],
    );
  });

  it("uses iOS and Android store artwork as evidence and official-artwork fallback", async () => {
    const fetchedImages: string[] = [];
    const progress: BrandGenerationProgressEvent[] = [];
    let synthesisInput: BrandSynthesisInput | undefined;
    const client: BrandResearchClient = {
      async search(request) {
        const platform = request.query.includes("apps.apple.com")
          ? "ios"
          : request.query.includes("play.google.com")
            ? "android"
            : undefined;
        return {
          query: request.query,
          answer: platform ? `${platform} app listing` : "Acme brand evidence",
          model: "databricks-gemini",
          citations: platform
            ? [
                {
                  url:
                    platform === "ios"
                      ? "https://apps.apple.com/us/app/acme/id123"
                      : "https://play.google.com/store/apps/details?id=acme",
                  title: "Acme Mobile",
                },
              ]
            : [{ url: "https://acme.example/", title: "Acme" }],
        };
      },
      async fetch(request) {
        if (request.url.includes("apps.apple.com")) {
          return {
            url: request.url,
            status: 200,
            contentType: "text/html",
            content:
              '<meta property="og:title" content="Acme on the App Store"><meta property="og:image" content="https://cdn.example/ios.png">',
            truncated: false,
          };
        }
        if (request.url.includes("play.google.com")) {
          return {
            url: request.url,
            status: 200,
            contentType: "text/html",
            content:
              '<meta property="og:title" content="Acme - Apps on Google Play"><meta property="og:image" content="https://cdn.example/android.webp">',
            truncated: false,
          };
        }
        return {
          url: request.url,
          status: 200,
          contentType: "text/html",
          title: "Acme",
          content: request.format === "html" ? "<html></html>" : "Acme source",
          truncated: false,
        };
      },
      async fetchAssetPage(request) {
        return this.fetch({ ...request, format: "html" });
      },
      async fetchImage(request) {
        fetchedImages.push(request.url);
        if (request.url.endsWith("/favicon.ico")) throw new Error("Official artwork unavailable");
        return {
          url: request.url,
          contentType: request.url.endsWith(".webp") ? "image/webp" : "image/png",
          data: artwork,
        };
      },
    };

    const generated = await generateBrandPackage(
      { prompt: "A mobile Acme experience for commuters" },
      {
        client,
        onProgress: (event) => {
          progress.push(BrandGenerationProgressEventSchema.parse(event));
        },
        synthesize: async (input) => {
          synthesisInput = input;
          return profile;
        },
        generateArtwork: async () => undefined,
      },
    );

    assert.deepEqual(fetchedImages, [
      "https://cdn.example/ios.png",
      "https://cdn.example/android.webp",
      "https://acme.example/favicon.ico",
    ]);
    assert.match(generated.brand.assets.logo.light, /^data:image\/png;base64,/);
    assert.match(generated.brand.assets.icon.light, /^data:image\/png;base64,/);
    assert.match(generated.brand.assets.favicon, /^data:image\/png;base64,/);
    assert.equal(synthesisInput?.research.visualReferences.length, 2);
    assert.ok(
      progress.some(
        ({ message, url }) =>
          message === "Reading the iOS App Store listing" && url?.includes("apps.apple.com"),
      ),
    );
    assert.equal(
      progress.filter(({ message, url }) => message.startsWith("Reading an image") && url).length,
      2,
    );
    for (const reference of synthesisInput!.research.visualReferences) {
      const image = reference.images[0]!;
      assert.equal(image.contentType, "image/png");
      assert.equal(image.sourceWidth, 1600);
      assert.equal(image.sourceHeight, 800);
      const metadata = await sharp(image.data).metadata();
      assert.equal(metadata.width, 1024);
      assert.equal(metadata.height, 512);
      const packaged = generated.visualReferences.find(
        ({ platform }) => platform === reference.platform,
      )!.images[0]!;
      assert.match(packaged.dataUrl!, /^data:image\/png;base64,/);
      assert.deepEqual(
        Buffer.from(packaged.dataUrl!.split(",")[1]!, "base64"),
        Buffer.from(image.data!),
      );
    }
    assert.deepEqual(
      generated.visualReferences.map(({ platform, images }) => ({
        platform,
        contentType: images[0]?.contentType,
      })),
      [
        { platform: "ios", contentType: "image/png" },
        { platform: "android", contentType: "image/png" },
      ],
    );
  });
});
