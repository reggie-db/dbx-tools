import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encodeIco } from "icojs";
import sharp from "sharp";
import { normalizeBrandImage, normalizeGeneratedBrandIcon } from "../src/images.ts";

describe("portable brand image conversion", () => {
  it("decodes ICO favicons and selects their largest embedded image", async () => {
    const small = await sharp({ create: { width: 16, height: 16, channels: 4, background: "red" } })
      .png()
      .toBuffer();
    const large = await sharp({
      create: { width: 128, height: 128, channels: 4, background: "blue" },
    })
      .png()
      .toBuffer();
    const source = await encodeIco([{ buffer: small }, { buffer: large }]);
    const converted = await normalizeBrandImage(new Uint8Array(source), "favicon");
    const metadata = await sharp(converted.data).metadata();
    assert.equal(converted.contentType, "image/png");
    assert.equal(metadata.width, 64);
    assert.equal(metadata.height, 64);
  });

  it("converts oversized transparent WebP artwork to bounded transparent PNG", async () => {
    const source = await sharp({
      create: {
        width: 1500,
        height: 750,
        channels: 4,
        background: { r: 255, g: 0, b: 0, alpha: 0.5 },
      },
    })
      .webp()
      .toBuffer();
    const converted = await normalizeBrandImage(source, "logo");
    const metadata = await sharp(converted.data).metadata();
    assert.equal(converted.contentType, "image/png");
    assert.equal(metadata.width, 1200);
    assert.equal(metadata.height, 600);
    assert.equal(metadata.hasAlpha, true);
  });

  it("places small icons on a square transparent canvas", async () => {
    const source = await sharp({
      create: { width: 16, height: 16, channels: 4, background: "red" },
    })
      .png()
      .toBuffer();
    const converted = await normalizeBrandImage(source, "icon");
    const metadata = await sharp(converted.data).metadata();
    assert.equal(metadata.width, 256);
    assert.equal(metadata.height, 256);
    assert.equal(metadata.hasAlpha, true);
  });

  it("keeps unused space transparent for a non-square mark", async () => {
    const source = await sharp({
      create: { width: 180, height: 90, channels: 4, background: "#f56a32" },
    })
      .png()
      .toBuffer();
    const converted = await normalizeBrandImage(source, "icon");
    const pixels = await sharp(converted.data).raw().toBuffer();
    const alphaAt = (x: number, y: number) => pixels[(y * 256 + x) * 4 + 3];
    assert.equal(alphaAt(128, 32), 0);
    assert.equal(alphaAt(128, 128), 255);
  });

  it("adds a transparent safe area around model-generated icons", async () => {
    const mark = await sharp({
      create: { width: 176, height: 176, channels: 4, background: "black" },
    })
      .png()
      .toBuffer();
    const source = await sharp({
      create: {
        width: 256,
        height: 256,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([{ input: mark, left: 40, top: 40 }])
      .png()
      .toBuffer();
    const converted = await normalizeGeneratedBrandIcon(source, "icon");
    const image = sharp(converted.data);
    const metadata = await image.metadata();
    const pixels = await image.raw().toBuffer();

    assert.equal(metadata.width, 256);
    assert.equal(metadata.height, 256);
    assert.equal(metadata.hasAlpha, true);
    assert.equal(pixels[3], 0);
    assert.equal(pixels[(128 * 256 + 128) * 4 + 3], 255);
  });

  it("removes detached vertical guide strokes without removing the brand mark", async () => {
    const mark = await sharp({
      create: { width: 80, height: 80, channels: 4, background: "#aab3b9" },
    })
      .png()
      .toBuffer();
    const line = await sharp({ create: { width: 5, height: 95, channels: 4, background: "black" } })
      .png()
      .toBuffer();
    const leaf = await sharp({
      create: { width: 20, height: 10, channels: 4, background: "#aab3b9" },
    })
      .png()
      .toBuffer();
    const source = await sharp({
      create: { width: 256, height: 256, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([
        { input: mark, left: 88, top: 96 },
        { input: leaf, left: 118, top: 80 },
        { input: line, left: 72, top: 90 },
        { input: line, left: 180, top: 90 },
      ])
      .png()
      .toBuffer();
    const converted = await normalizeGeneratedBrandIcon(source, "icon");
    const pixels = await sharp(converted.data).raw().toBuffer();
    const alphaAt = (x: number, y: number) => pixels[(y * 256 + x) * 4 + 3];
    assert.equal(alphaAt(35, 128), 0);
    assert.equal(alphaAt(215, 128), 0);
    assert.equal(alphaAt(128, 128), 255);
    assert.ok((alphaAt(128, 45) ?? 0) > 0);
  });

  it("removes a near-white backing plate and enlarges the remaining mark", async () => {
    const plate = await sharp({
      create: { width: 180, height: 120, channels: 4, background: "white" },
    })
      .composite([
        {
          input: await sharp({
            create: { width: 64, height: 64, channels: 4, background: "#d97745" },
          })
            .png()
            .toBuffer(),
          left: 58,
          top: 28,
        },
      ])
      .png()
      .toBuffer();
    const source = await sharp({
      create: {
        width: 256,
        height: 256,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .composite([{ input: plate, left: 38, top: 68 }])
      .png()
      .toBuffer();

    const converted = await normalizeBrandImage(source, "icon");
    const pixels = await sharp(converted.data).raw().toBuffer();
    const alphaAt = (x: number, y: number) => pixels[(y * 256 + x) * 4 + 3];
    const redAt = (x: number, y: number) => pixels[(y * 256 + x) * 4];

    assert.equal(alphaAt(128, 20), 0);
    assert.equal(alphaAt(128, 128), 255);
    assert.ok((redAt(128, 128) ?? 0) > 180);
    assert.ok((alphaAt(128, 40) ?? 0) > 0);
  });

  it("rejects generated icon tiles that fill the canvas", async () => {
    const source = await sharp({
      create: { width: 256, height: 256, channels: 4, background: "black" },
    })
      .png()
      .toBuffer();

    await assert.rejects(normalizeGeneratedBrandIcon(source, "icon"), /transparent safe area/);
  });

  it("accepts a generated mark on white after clearing its backing", async () => {
    const mark = await sharp({
      create: { width: 80, height: 80, channels: 4, background: "#e27740" },
    })
      .png()
      .toBuffer();
    const source = await sharp({
      create: { width: 256, height: 256, channels: 4, background: "white" },
    })
      .composite([{ input: mark, left: 88, top: 88 }])
      .png()
      .toBuffer();
    const converted = await normalizeGeneratedBrandIcon(source, "icon");
    const pixels = await sharp(converted.data).raw().toBuffer();
    assert.equal(pixels[3], 0);
    assert.equal(pixels[(128 * 256 + 128) * 4 + 3], 255);
  });

  for (const normalize of [normalizeBrandImage, normalizeGeneratedBrandIcon]) {
    for (const purpose of ["icon", "favicon"] as const) {
      it(`${normalize.name} preserves enclosed white ${purpose} details when removing backing`, async () => {
        const detail = await sharp({
          create: { width: 30, height: 30, channels: 4, background: "white" },
        })
          .png()
          .toBuffer();
        const mark = await sharp({
          create: { width: 100, height: 100, channels: 4, background: "#d03030" },
        })
          .composite([{ input: detail, left: 35, top: 35 }])
          .png()
          .toBuffer();
        const source = await sharp({
          create: { width: 200, height: 200, channels: 4, background: "#f4f4f4" },
        })
          .composite([{ input: mark, left: 50, top: 50 }])
          .png()
          .toBuffer();
        const converted = await normalize(source, purpose);
        const { data, info } = await sharp(converted.data)
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        const center =
          (Math.floor(info.height / 2) * info.width + Math.floor(info.width / 2)) * info.channels;
        assert.deepEqual([...data.subarray(center, center + 4)], [255, 255, 255, 255]);
        assert.equal(data[3], 0);
      });
    }
  }

  it("rejects fully transparent output", async () => {
    const source = await sharp({
      create: {
        width: 64,
        height: 64,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      },
    })
      .png()
      .toBuffer();
    await assert.rejects(normalizeBrandImage(source, "icon"), /fully transparent/);
  });

  it("rejects corrupt, oversized, and decompression-heavy inputs", async () => {
    await assert.rejects(normalizeBrandImage(new Uint8Array([1, 2, 3]), "icon"));
    await assert.rejects(normalizeBrandImage(new Uint8Array(8 * 1024 * 1024 + 1), "icon"), /8 MiB/);
    const oversized = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="5000" height="5000"/>',
    );
    await assert.rejects(normalizeBrandImage(oversized, "logo"), /pixel limit/i);
  });

  it("preserves explicit cancellation", async () => {
    const controller = new AbortController();
    controller.abort(new Error("Cancelled by user"));
    await assert.rejects(
      normalizeBrandImage(new Uint8Array(), "logo", controller.signal),
      /Cancelled by user/,
    );
  });
});
