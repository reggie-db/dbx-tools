import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { encodeIco } from "icojs";
import sharp from "sharp";
import { normalizeBrandImage } from "../src/images.ts";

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

  it("does not enlarge small icons", async () => {
    const source = await sharp({
      create: { width: 16, height: 16, channels: 4, background: "red" },
    })
      .png()
      .toBuffer();
    const converted = await normalizeBrandImage(source, "icon");
    const metadata = await sharp(converted.data).metadata();
    assert.equal(metadata.width, 16);
    assert.equal(metadata.height, 16);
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
