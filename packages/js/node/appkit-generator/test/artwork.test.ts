import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { collectBrandIconCandidates } from "../src/artwork.ts";
import type { BrandResearch } from "../src/research.ts";

function dataUrl(value: string): string {
  return `data:image/png;base64,${Buffer.from(value).toString("base64")}`;
}

describe("brand artwork evidence", () => {
  it("collects and deduplicates official and app-store icon candidates", () => {
    const research: BrandResearch = {
      query: "Acme brand",
      answer: "Acme brand evidence",
      model: "test-model",
      sources: [],
      officialPageUrl: "https://acme.example/",
      assets: {
        icon: { light: dataUrl("official-icon") },
        favicon: dataUrl("official-icon"),
        logo: { light: dataUrl("official-logo") },
      },
      visualReferences: [
        {
          platform: "ios",
          appName: "Acme",
          pageUrl: "https://apps.apple.com/acme",
          images: [
            {
              url: "https://cdn.example/duplicate.png",
              role: "icon",
              contentType: "image/png",
              data: new Uint8Array(Buffer.from("official-icon")),
            },
            {
              url: "https://cdn.example/app-icon.png",
              role: "icon",
              contentType: "image/png",
              data: new Uint8Array(Buffer.from("app-icon")),
            },
            {
              url: "https://cdn.example/screenshot.png",
              role: "reference",
              contentType: "image/png",
              data: new Uint8Array(Buffer.from("screenshot")),
            },
          ],
        },
      ],
    };

    assert.deepEqual(
      collectBrandIconCandidates(research).map(({ data }) => Buffer.from(data).toString()),
      ["official-icon", "official-logo", "app-icon"],
    );
  });
});
