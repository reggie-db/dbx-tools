/**
 * Bounded image conversion for portable branding and visual research.
 *
 * @module
 */

import { decodeIco, isIco } from "icojs";
import sharp from "sharp";

const IMAGE_BOUNDS = {
  logo: { width: 1200, height: 600 },
  icon: { width: 256, height: 256 },
  favicon: { width: 64, height: 64 },
  iconReference: { width: 1024, height: 1024 },
  reference: { width: 1024, height: 1024 },
  photo: { width: 1600, height: 1600 },
} as const;

const ICON_SAFE_AREA = 0.78;

interface RawImage {
  data: Buffer;
  width: number;
  height: number;
  channels: number;
}

function pixelOffset(image: RawImage, x: number, y: number): number {
  return (y * image.width + x) * image.channels;
}

function removeNearWhiteBacking(image: RawImage): Buffer {
  const alphaChannel = image.channels - 1;
  let left = image.width;
  let top = image.height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const offset = pixelOffset(image, x, y);
      if ((image.data[offset + alphaChannel] ?? 0) <= 16) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < left || bottom < top) return image.data;

  const inset = Math.min(4, Math.floor(Math.min(right - left, bottom - top) / 8));
  const corners = [
    pixelOffset(image, left + inset, top + inset),
    pixelOffset(image, right - inset, top + inset),
    pixelOffset(image, left + inset, bottom - inset),
    pixelOffset(image, right - inset, bottom - inset),
  ];
  if (corners.some((offset) => (image.data[offset + alphaChannel] ?? 0) < 240)) {
    return image.data;
  }
  const background = [0, 1, 2].map((channel) =>
    Math.round(
      corners.reduce((sum, offset) => sum + (image.data[offset + channel] ?? 0), 0) /
        corners.length,
    ),
  );
  if (
    background.some((value) => value < 224) ||
    Math.max(...background) - Math.min(...background) > 20
  ) {
    return image.data;
  }
  const matchesBackground = (horizontal: number, vertical: number): boolean => {
    const offset = pixelOffset(image, horizontal, vertical);
    if ((image.data[offset + alphaChannel] ?? 0) <= 16) return false;
    return background.every(
      (value, channel) => Math.abs((image.data[offset + channel] ?? 0) - value) <= 24,
    );
  };
  const output = Buffer.from(image.data);
  const visited = new Uint8Array(image.width * image.height);
  const queue: number[] = [];
  const enqueue = (horizontal: number, vertical: number) => {
    if (horizontal < left || horizontal > right || vertical < top || vertical > bottom) return;
    const index = vertical * image.width + horizontal;
    if (visited[index] || !matchesBackground(horizontal, vertical)) return;
    visited[index] = 1;
    queue.push(index);
  };
  for (let horizontal = left; horizontal <= right; horizontal += 1) {
    enqueue(horizontal, top);
    enqueue(horizontal, bottom);
  }
  for (let vertical = top + 1; vertical < bottom; vertical += 1) {
    enqueue(left, vertical);
    enqueue(right, vertical);
  }
  let removed = 0;
  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const index = queue[cursor]!;
    const horizontal = index % image.width;
    const vertical = Math.floor(index / image.width);
    output[pixelOffset(image, horizontal, vertical) + alphaChannel] = 0;
    removed += 1;
    enqueue(horizontal - 1, vertical);
    enqueue(horizontal + 1, vertical);
    enqueue(horizontal, vertical - 1);
    enqueue(horizontal, vertical + 1);
  }
  return removed >= Math.max(16, (right - left + 1) * (bottom - top + 1) * 0.05)
    ? output
    : image.data;
}

function removeIsolatedGuideLines(image: RawImage): Buffer | undefined {
  const { width, height, channels, data } = image;
  const seen = new Uint8Array(width * height);
  const components: { pixels: number[]; area: number; width: number; height: number }[] = [];
  for (let start = 0; start < seen.length; start += 1) {
    if (seen[start] || (data[start * channels + channels - 1] ?? 0) <= 16) continue;
    const pixels = [start];
    seen[start] = 1;
    let left = start % width;
    let right = left;
    let top = Math.floor(start / width);
    let bottom = top;
    for (let cursor = 0; cursor < pixels.length; cursor += 1) {
      const index = pixels[cursor]!;
      const x = index % width;
      const y = Math.floor(index / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      for (const neighbor of [
        x > 0 ? index - 1 : -1,
        x + 1 < width ? index + 1 : -1,
        y > 0 ? index - width : -1,
        y + 1 < height ? index + width : -1,
      ]) {
        if (
          neighbor < 0 ||
          seen[neighbor] ||
          (data[neighbor * channels + channels - 1] ?? 0) <= 16
        ) {
          continue;
        }
        seen[neighbor] = 1;
        pixels.push(neighbor);
      }
    }
    components.push({
      pixels,
      area: pixels.length,
      width: right - left + 1,
      height: bottom - top + 1,
    });
  }
  const largest = Math.max(0, ...components.map(({ area }) => area));
  if (largest < width * height * 0.01) return undefined;
  const lines = components.filter(
    ({ area, width: lineWidth, height: lineHeight }) =>
      area < largest * 0.5 &&
      lineWidth <= width * 0.07 &&
      lineHeight >= height * 0.2 &&
      lineHeight >= lineWidth * 5,
  );
  if (!lines.length) return undefined;
  const output = Buffer.from(data);
  for (const line of lines) {
    for (const pixel of line.pixels) output[pixel * channels + channels - 1] = 0;
  }
  return output;
}

async function normalizeSquareIcon(
  source: Uint8Array,
  bounds: { width: number; height: number },
): Promise<Buffer> {
  const raw = await sharp(source)
    .resize({
      ...bounds,
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const alphaChannel = raw.info.channels - 1;
  if (
    !raw.data.some(
      (_value, index) => index % raw.info.channels === alphaChannel && raw.data[index]! > 0,
    )
  ) {
    throw new TypeError("Converted brand image is fully transparent");
  }
  const cleaned = removeNearWhiteBacking({
    data: raw.data,
    width: raw.info.width,
    height: raw.info.height,
    channels: raw.info.channels,
  });
  const innerWidth = Math.round(bounds.width * ICON_SAFE_AREA);
  const innerHeight = Math.round(bounds.height * ICON_SAFE_AREA);
  const horizontalPadding = bounds.width - innerWidth;
  const verticalPadding = bounds.height - innerHeight;
  return sharp(cleaned, {
    raw: {
      width: raw.info.width,
      height: raw.info.height,
      channels: raw.info.channels,
    },
  })
    .trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 })
    .resize({
      width: innerWidth,
      height: innerHeight,
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .extend({
      top: Math.floor(verticalPadding / 2),
      bottom: Math.ceil(verticalPadding / 2),
      left: Math.floor(horizontalPadding / 2),
      right: Math.ceil(horizontalPadding / 2),
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .ensureAlpha()
    .png({ compressionLevel: 9 })
    .toBuffer();
}

/** Decode, resize without cropping or enlargement, and encode a portable image. */
export async function normalizeBrandImage(
  source: Uint8Array,
  purpose: keyof typeof IMAGE_BOUNDS,
  signal?: AbortSignal,
): Promise<{ data: Uint8Array; contentType: string }> {
  signal?.throwIfAborted();
  if (source.byteLength > 8 * 1024 * 1024) {
    throw new RangeError("Brand image input exceeds 8 MiB");
  }
  let input = Buffer.from(source);
  if (input.byteLength >= 4 && isIco(input)) {
    const icons = await decodeIco(input, "image/png");
    const largest = icons.sort(
      (left, right) => right.width * right.height - left.width * left.height,
    )[0];
    if (!largest) throw new TypeError("Brand icon contains no images");
    input = Buffer.from(largest.buffer);
    signal?.throwIfAborted();
  }
  const pipeline = sharp(input, {
    autoOrient: true,
    limitInputPixels: 16 * 1024 * 1024,
    pages: 1,
  });
  const photographic = purpose === "reference" || purpose === "photo";
  const square = purpose === "icon" || purpose === "favicon";
  const data = square
    ? await normalizeSquareIcon(
        await pipeline.ensureAlpha().png().toBuffer(),
        IMAGE_BOUNDS[purpose],
      )
    : await (
        photographic
          ? pipeline
              .resize({ ...IMAGE_BOUNDS[purpose], fit: "inside", withoutEnlargement: true })
              .flatten({ background: "#ffffff" })
              .jpeg({ quality: 85 })
          : pipeline
              .resize({ ...IMAGE_BOUNDS[purpose], fit: "inside", withoutEnlargement: true })
              .png({ compressionLevel: 9 })
      ).toBuffer();
  signal?.throwIfAborted();
  if (data.byteLength > 1024 * 1024) {
    throw new RangeError("Converted brand image exceeds 1 MiB");
  }
  const alpha = (await sharp(data).stats()).channels[3];
  if (alpha?.max === 0) {
    throw new TypeError("Converted brand image is fully transparent");
  }
  return { data, contentType: photographic ? "image/jpeg" : "image/png" };
}

/** Fit model-generated artwork inside a square transparent safe area. */
export async function normalizeGeneratedBrandIcon(
  source: Uint8Array,
  purpose: "icon" | "favicon",
  signal?: AbortSignal,
): Promise<{ data: Uint8Array; contentType: string }> {
  const edgeCheck = await sharp(source, {
    autoOrient: true,
    limitInputPixels: 16 * 1024 * 1024,
    pages: 1,
  })
    .resize({
      width: 128,
      height: 128,
      fit: "contain",
      background: { r: 0, g: 0, b: 0, alpha: 0 },
    })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const { width, height, channels } = edgeCheck.info;
  const cleanedEdges = removeNearWhiteBacking({ data: edgeCheck.data, width, height, channels });
  const alphaAt = (x: number, y: number) => cleanedEdges[(y * width + x) * channels + 3] ?? 0;
  const touchesEdge =
    Array.from({ length: width }, (_, x) => alphaAt(x, 0) > 16 || alphaAt(x, height - 1) > 16).some(
      Boolean,
    ) ||
    Array.from({ length: height }, (_, y) => alphaAt(0, y) > 16 || alphaAt(width - 1, y) > 16).some(
      Boolean,
    );
  if (touchesEdge) {
    throw new TypeError("Generated brand mark lacks a transparent safe area");
  }
  const converted = await normalizeBrandImage(source, purpose, signal);
  const raw = await sharp(converted.data).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const cleaned = removeIsolatedGuideLines({ data: raw.data, ...raw.info });
  if (!cleaned) return converted;
  signal?.throwIfAborted();
  return {
    data: await sharp(cleaned, {
      raw: { width: raw.info.width, height: raw.info.height, channels: raw.info.channels },
    })
      .png({ compressionLevel: 9 })
      .toBuffer(),
    contentType: "image/png",
  };
}
