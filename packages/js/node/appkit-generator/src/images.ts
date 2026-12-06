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
  reference: { width: 1024, height: 1024 },
} as const;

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
  }).resize({ ...IMAGE_BOUNDS[purpose], fit: "inside", withoutEnlargement: true });
  const screenshot = purpose === "reference";
  const data = await (
    screenshot
      ? pipeline.flatten({ background: "#ffffff" }).jpeg({ quality: 85 })
      : pipeline.png({ compressionLevel: 9 })
  ).toBuffer();
  signal?.throwIfAborted();
  if (data.byteLength > 1024 * 1024) {
    throw new RangeError("Converted brand image exceeds 1 MiB");
  }
  return { data, contentType: screenshot ? "image/jpeg" : "image/png" };
}
