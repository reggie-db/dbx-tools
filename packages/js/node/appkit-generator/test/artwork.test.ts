import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { WorkspaceClient } from "@databricks/appkit";
import sharp from "sharp";

import { brand } from "./fixtures.ts";
import { collectBrandIconCandidates, repairBrandArtwork } from "../src/artwork.ts";
import type { BrandResearch } from "../src/research.ts";

function dataUrl(value: string): string {
  return `data:image/png;base64,${Buffer.from(value).toString("base64")}`;
}

describe("brand artwork evidence", () => {
  it("removes the white plate from a saved icon without invoking a model", async () => {
    const mark = await sharp({
      create: { width: 32, height: 32, channels: 4, background: "#777777" },
    })
      .png()
      .toBuffer();
    const source = await sharp({
      create: { width: 100, height: 60, channels: 4, background: "white" },
    })
      .composite([{ input: mark, left: 34, top: 14 }])
      .png()
      .toBuffer();
    const url = `data:image/png;base64,${source.toString("base64")}`;
    const repaired = await repairBrandArtwork(
      {
        ...brand,
        brand: {
          ...brand.brand,
          assets: { logo: { light: url }, icon: { light: url }, favicon: url },
        },
      },
      { generateArtwork: async () => assert.fail("A valid mark does not need a model") },
    );
    const image = Buffer.from(repaired.icon.light.split(",")[1]!, "base64");
    const pixels = await sharp(image).raw().toBuffer();
    const alphaAt = (x: number, y: number) => pixels[(y * 256 + x) * 4 + 3];
    assert.equal(alphaAt(128, 20), 0);
    assert.equal(alphaAt(128, 128), 255);
    assert.ok((pixels[(128 * 256 + 128) * 4] ?? 255) < 200);
    assert.equal(repaired.logo.light, repaired.icon.light);
  });

  it("records repair origin while preserving untouched variants and placement", async () => {
    const source = await sharp({
      create: { width: 64, height: 64, channels: 4, background: "#335577" },
    })
      .png()
      .toBuffer();
    const url = `data:image/png;base64,${source.toString("base64")}`;
    const dark = dataUrl("dark-icon");
    const repaired = await repairBrandArtwork(
      {
        ...brand,
        brand: {
          ...brand.brand,
          assets: {
            logo: { light: "https://acme.example/logo.svg" },
            icon: {
              light: url,
              dark,
              onPrimary: "backed",
              availability: {
                light: {
                  status: "verified",
                  source: "https://acme.example/icon.png",
                  page: "https://acme.example/",
                },
                dark: { status: "verified", source: "https://acme.example/icon-dark.png" },
              },
            },
            favicon: url,
          },
        },
      },
      { generateArtwork: async () => assert.fail("A valid mark does not need a model") },
    );
    assert.equal(repaired.icon.dark, dark);
    assert.equal(repaired.icon.onPrimary, "backed");
    assert.deepEqual(repaired.icon.availability, {
      light: {
        status: "repaired",
        source: "https://acme.example/icon.png",
        page: "https://acme.example/",
      },
      dark: { status: "verified", source: "https://acme.example/icon-dark.png" },
    });
    assert.deepEqual(repaired.logo, { light: "https://acme.example/logo.svg" });
  });

  it("asks an image model when the saved icon is unavailable", async () => {
    const replacement = dataUrl("replacement");
    const repaired = await repairBrandArtwork(
      {
        ...brand,
        brand: {
          ...brand.brand,
          assets: {
            ...brand.brand.assets,
            icon: { light: "https://example.com/missing.png" },
          },
        },
        visualReferences: [
          {
            platform: "ios",
            appName: "Acme",
            pageUrl: "https://apps.apple.com/acme",
            images: [{ url: "https://cdn.example/icon.png", dataUrl: dataUrl("store-icon") }],
          },
        ],
      },
      {
        fetchImage: async () => {
          throw new Error("Unavailable");
        },
        generateArtwork: async ({ research }) => {
          assert.equal(collectBrandIconCandidates(research).length, 1);
          return {
            logo: { light: replacement },
            icon: { light: replacement },
            favicon: replacement,
          };
        },
      },
    );
    assert.equal(repaired.icon.light, replacement);
    assert.equal(repaired.logo.light, brand.brand.assets.logo.light);
  });

  it("uses collected artwork when explicitly asked to generate a replacement", async () => {
    const icon = dataUrl("old-icon");
    const replacement = dataUrl("new-icon");
    const progress: unknown[] = [];
    const workspaceClient = { owner: "operator" } as unknown as WorkspaceClient;
    const repaired = await repairBrandArtwork(
      {
        ...brand,
        brand: {
          ...brand.brand,
          assets: { ...brand.brand.assets, logo: { light: icon }, icon: { light: icon } },
        },
      },
      {
        mode: "generate",
        workspaceClient,
        onProgress: (event) => {
          progress.push(event);
        },
        fetchImage: async () => assert.fail("Generate must not reuse the saved icon directly"),
        generateArtwork: async ({ research, workspaceClient: received, onProgress }) => {
          assert.equal(received, workspaceClient);
          assert.equal(collectBrandIconCandidates(research).length, 1);
          assert.equal(research.assets?.icon.light, icon);
          await onProgress?.({
            type: "progress",
            stage: "assets",
            status: "running",
            message: "Generating replacement artwork",
          });
          return {
            logo: { light: replacement },
            icon: { light: replacement },
            favicon: replacement,
          };
        },
      },
    );
    assert.equal(repaired.icon.light, replacement);
    assert.equal(progress.length, 1);
    assert.equal(repaired.logo.light, replacement);
  });

  it("collects and deduplicates official and app-store icon candidates", () => {
    const research: BrandResearch = {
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
