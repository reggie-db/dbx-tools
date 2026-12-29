import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, it } from "node:test";
import { BrandContextSchema, parseBrandContext } from "@dbx-tools/shared-core";
import { BrandPackageSchema } from "@dbx-tools/shared-generator";

import { brand } from "./fixtures.ts";
import {
  discoverFontFaces,
  fontEmbeddingEvidence,
  parseFontFaceRules,
  resolveFontFaces,
  verifyFontFace,
} from "../src/fonts.ts";
import { synthesizeBrandPackage } from "../src/generate.ts";
import type { BrandResearch, BrandResearchClient } from "../src/research.ts";

// Genuine DM Sans faces from @fontsource/dm-sans, licensed under SIL OFL 1.1
// (see that package's LICENSE); the font name tables cite the OFL URL.
const fixtureRoot = path.join(
  path.dirname(createRequire(import.meta.url).resolve("@fontsource/dm-sans/package.json")),
  "files",
);
const fixture = (name: string) => readFile(path.join(fixtureRoot, name));
const regular = new Uint8Array(await fixture("dm-sans-latin-400-normal.woff2"));
const boldItalic = new Uint8Array(await fixture("dm-sans-latin-700-italic.woff2"));
const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");
const license = await readFile(path.join(fixtureRoot, "..", "LICENSE"), "utf8");

const stylesheet = `
  /* Brand faces */
  @font-face {
    font-family: 'DM Sans';
    font-style: normal;
    font-weight: 400;
    src: url(../fonts/regular.woff2) format('woff2'), url(../fonts/regular.woff) format('woff');
  }
  @font-face { font-family: "DM Sans"; font-style: italic; font-weight: 700; src: url("/fonts/bold-italic.woff2") format("woff2"); }
  @font-face { font-family: "DM Sans"; font-style: normal; font-weight: 900; src: url(/fonts/mislabeled.woff2) format("woff2"); }
  @font-face { font-family: "DM Sans"; font-style: normal; font-weight: 300; src: url(/fonts/corrupt.woff2) format("woff2"); }
  @font-face { font-family: "DM Sans"; font-style: normal; font-weight: 500; src: url(/fonts/missing.woff2) format("woff2"); }
  @font-face { font-family: "Other Sans"; font-weight: 400; src: url(/fonts/other.woff2) format("woff2"); }
`;

const officialPageHtml = `<html><head>
  <link rel="stylesheet" href="/assets/css/brand.css">
  <link rel="stylesheet" href="https://cdn.thirdparty.example/fonts.css">
</head><body></body></html>`;

function controlledClient(requests: string[]): BrandResearchClient {
  const fonts = new Map<string, Uint8Array>([
    ["https://acme.example/assets/css/fonts/regular.woff2", regular],
    ["https://acme.example/fonts/bold-italic.woff2", boldItalic],
    ["https://acme.example/fonts/mislabeled.woff2", regular],
    [
      "https://acme.example/fonts/corrupt.woff2",
      new Uint8Array([...new TextEncoder().encode("wOF2"), ...new Uint8Array(64)]),
    ],
  ]);
  return {
    async search() {
      throw new Error("Unexpected search");
    },
    async fetch() {
      throw new Error("Unexpected page fetch");
    },
    async fetchAssetPage(request) {
      requests.push(request.url);
      if (request.url !== "https://acme.example/assets/css/brand.css") {
        throw new Error("Unexpected stylesheet");
      }
      return {
        // Served after a redirect, so relative sources resolve against this URL.
        url: "https://acme.example/assets/css/v2/brand.css",
        status: 200,
        contentType: "text/css",
        content: stylesheet,
        truncated: false,
      };
    },
    async fetchImage() {
      throw new Error("Unexpected image fetch");
    },
    async fetchFont(request) {
      requests.push(request.url);
      const data = fonts.get(request.url);
      if (!data) throw new Error("Font unavailable");
      return { url: request.url, contentType: "font/woff2", data };
    },
  };
}

const typography = { sans: "'DM Sans', ui-sans-serif, sans-serif", mono: "ui-monospace" };
const research = { officialPageUrl: "https://acme.example/", officialPageHtml };

describe("verified brand font faces", () => {
  it("parses @font-face rules against the stylesheet's final URL", () => {
    const faces = parseFontFaceRules(stylesheet, "https://acme.example/assets/css/v2/brand.css");
    assert.deepEqual(faces[0], {
      family: "DM Sans",
      weight: 400,
      style: "normal",
      url: "https://acme.example/assets/css/fonts/regular.woff2",
      format: "woff2",
      declaredBy: "https://acme.example/assets/css/v2/brand.css",
    });
    assert.deepEqual(
      parseFontFaceRules(
        "@font-face{font-family:V;font-weight:100 900;font-style:oblique 10deg;src:url(v.ttf)}",
        "https://acme.example/",
      )[0]?.weight,
      { min: 100, max: 900 },
    );
  });

  it("keeps the Latin part of a face split by script", () => {
    const face = (file: string, range: string) =>
      `@font-face{font-family:V;src:url(${file}.woff2);unicode-range:${range}}`;
    const css = [
      face("cyrillic", "U+0301,U+0400-045F"),
      face("latin", "U+0000-00FF,U+0131"),
      face("wildcard", "U+4??"),
    ].join("");
    assert.deepEqual(
      parseFontFaceRules(css, "https://acme.example/").map(({ url }) => url),
      ["https://acme.example/latin.woff2"],
    );
  });

  it("decodes genuine faces and rejects mismatched or corrupt bytes", () => {
    const font = verifyFontFace({ family: "DM Sans", format: "woff2" }, boldItalic);
    assert.deepEqual(fontEmbeddingEvidence(font), {
      permission: "permitted",
      evidence: "https://scripts.sil.org/OFL",
    });
    assert.match(license, /SIL OPEN FONT LICENSE/i);
    assert.throws(() => verifyFontFace({ family: "Inter", format: "woff2" }, regular), /family/);
    assert.throws(
      () => verifyFontFace({ family: "DM Sans", format: "woff" }, regular),
      /Expected woff/,
    );
    const restricted = {
      ...font,
      "OS/2": { ...font["OS/2"]!, fsType: { noEmbedding: true, viewOnly: false, editable: false } },
    };
    assert.equal(fontEmbeddingEvidence(restricted as typeof font).permission, "prohibited");
    const unlicensed = { ...font, "OS/2": font["OS/2"], getName: () => null };
    assert.deepEqual(fontEmbeddingEvidence(unlicensed as typeof font), { permission: "unknown" });
  });

  it("keeps verified faces remote by default and only fetches stylesheet evidence", async () => {
    const requests: string[] = [];
    const client = controlledClient(requests);
    const declared = await discoverFontFaces(research, client);
    const { faces, notes } = await resolveFontFaces(typography, declared, { client });
    assert.deepEqual(faces, [
      {
        family: "DM Sans",
        format: "woff2",
        weight: 400,
        style: "normal",
        url: "https://acme.example/assets/css/fonts/regular.woff2",
        sha256: sha256(regular),
        embedding: { permission: "permitted", evidence: "https://scripts.sil.org/OFL" },
      },
      {
        family: "DM Sans",
        format: "woff2",
        weight: 700,
        style: "italic",
        url: "https://acme.example/fonts/bold-italic.woff2",
        sha256: sha256(boldItalic),
        embedding: { permission: "permitted", evidence: "https://scripts.sil.org/OFL" },
      },
      // The stylesheet decides the weight; licensed files often carry other numbers.
      {
        family: "DM Sans",
        format: "woff2",
        weight: 900,
        style: "normal",
        url: "https://acme.example/fonts/mislabeled.woff2",
        sha256: sha256(regular),
        embedding: { permission: "permitted", evidence: "https://scripts.sil.org/OFL" },
      },
    ]);
    assert.equal(notes.length, 2);
    // Signature-valid but undecodable bytes are rejected by the decoder.
    assert.match(notes[0]!, /^DM Sans 300 normal: /);
    assert.equal(notes[1], "DM Sans 500 normal: source unavailable");
    assert.ok(!requests.some((url) => url.includes("other.woff2")));
  });

  it("embeds permitted faces only on opt-in and round-trips the package", async () => {
    const generated = await synthesizeBrandPackage(
      { name: "Acme", website: "https://acme.example/" },
      {
        answer: "Acme",
        model: "test",
        sources: [{ url: "https://acme.example/", fetched: true, content: "Acme" }],
        ...research,
        visualReferences: [],
      } satisfies BrandResearch,
      {
        client: controlledClient([]),
        embedFonts: true,
        synthesize: async ({ siteFonts }) => {
          assert.deepEqual(siteFonts, ["DM Sans", "Other Sans"]);
          return {
            name: brand.brand.name,
            shortName: brand.brand.shortName,
            tagline: "Acme",
            description: brand.brand.description,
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
            typography,
            voice: {
              audience: ["builders"],
              tone: ["direct"],
              principles: ["Be clear."],
              avoid: ["hype"],
            },
            links: { website: "https://acme.example/" },
          };
        },
        generateArtwork: async () => undefined,
      },
    );
    const faces = generated.brand.typography.faces ?? [];
    assert.equal(generated.brand.typography.webFont, undefined);
    assert.deepEqual(
      faces.map(({ weight, style, source }) => [weight, style, source]),
      [
        [400, "normal", "https://acme.example/assets/css/fonts/regular.woff2"],
        [700, "italic", "https://acme.example/fonts/bold-italic.woff2"],
        [900, "normal", "https://acme.example/fonts/mislabeled.woff2"],
      ],
    );
    for (const [face, bytes] of [
      [faces[0]!, regular],
      [faces[1]!, boldItalic],
    ] as const) {
      const decoded = Buffer.from(face.url.slice(face.url.indexOf(",") + 1), "base64");
      assert.deepEqual(new Uint8Array(decoded), bytes);
      assert.equal(face.sha256, sha256(decoded));
    }
    const reparsed = BrandPackageSchema.parse(JSON.parse(JSON.stringify(generated)));
    assert.deepEqual(reparsed, generated);
    assert.deepEqual(BrandContextSchema.parse(parseBrandContext(reparsed.brand)), reparsed.brand);
  });

  it("propagates cancellation", async () => {
    const controller = new AbortController();
    controller.abort();
    const client = controlledClient([]);
    await assert.rejects(
      discoverFontFaces(
        research,
        {
          async fetchAssetPage(request, signal) {
            signal?.throwIfAborted();
            return client.fetchAssetPage(request, signal);
          },
        },
        controller.signal,
      ),
      { name: "AbortError" },
    );
  });
});
