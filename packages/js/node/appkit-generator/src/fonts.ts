/// <reference path="./fontkit.d.ts" />
/**
 * Verified font-face discovery for generated brand packages.
 *
 * Faces come only from `@font-face` rules in the official page's inline styles
 * and its first-party linked stylesheets. Each face's bytes are fetched through
 * the web-search font fetch, hashed, decoded with fontkit, and checked against
 * the declared family, weight, and style. Embedding needs both the explicit
 * `embedFonts` opt-in and positive license evidence; fetchability alone is not
 * permission.
 *
 * @module
 */

import { createHash } from "node:crypto";
import {
  type BrandContext,
  type BrandFontFace,
  MAX_BRAND_FONT_FACES,
  log,
  toError,
} from "@dbx-tools/shared-core";
import { create as decodeFont, type FontkitFont } from "fontkit";
import type { BrandResearch, BrandResearchClient } from "./research.ts";

const logger = log.logger("brand/fonts");

/** Bounds applied while resolving verified font faces. */
export const BRAND_FONT_LIMITS = {
  /** Linked stylesheets fetched from the official page. */
  maxStylesheets: 4,
  /** Characters read from one stylesheet. */
  maxStylesheetLength: 200_000,
  /** Faces fetched and verified per package. */
  maxFaces: MAX_BRAND_FONT_FACES,
  /** Bytes accepted for one font file. */
  maxFileBytes: 2 * 1024 * 1024,
  /** Total font bytes embedded in one package. */
  maxEmbeddedBytes: 6 * 1024 * 1024,
} as const;

type FontFormat = BrandFontFace["format"];
type FontStyle = BrandFontFace["style"];
type FontWeight = BrandFontFace["weight"];

/** One `@font-face` rule resolved against its stylesheet's final URL. */
export interface DeclaredFontFace {
  /** Declared `font-family`. */
  family: string;
  /** Declared weight or variable range. */
  weight: FontWeight;
  /** Declared style. */
  style: FontStyle;
  /** Absolute HTTPS URL of the preferred supported source. */
  url: string;
  /** Format of the preferred source. */
  format: FontFormat;
  /** Stylesheet or page that declared the face. */
  declaredBy: string;
}

/** Faces resolved for one package plus reasons for faces that were left out. */
export interface ResolvedFontFaces {
  /** Verified faces in declaration order. */
  faces: BrandFontFace[];
  /** Human-readable reasons for omitted or non-embedded faces. */
  notes: string[];
}

const FORMAT_PREFERENCE: readonly FontFormat[] = ["woff2", "woff", "truetype", "opentype"];

const formatFromHint = (hint: string | undefined, url: URL): FontFormat | undefined => {
  const normalized = hint?.toLowerCase().replace(/["']/g, "").trim();
  if (normalized === "woff2" || normalized === "woff") return normalized;
  if (normalized === "truetype" || normalized === "ttf") return "truetype";
  if (normalized === "opentype" || normalized === "otf") return "opentype";
  const pathname = url.pathname.toLowerCase();
  if (pathname.endsWith(".woff2")) return "woff2";
  if (pathname.endsWith(".woff")) return "woff";
  if (pathname.endsWith(".ttf")) return "truetype";
  if (pathname.endsWith(".otf")) return "opentype";
  return undefined;
};

const unquote = (value: string): string =>
  value
    .trim()
    .replace(/^(['"])(.*)\1$/s, "$2")
    .trim();

const parseWeight = (value: string | undefined): FontWeight | undefined => {
  const tokens = (value ?? "normal").trim().toLowerCase().split(/\s+/);
  const weight = (token: string) =>
    token === "normal" ? 400 : token === "bold" ? 700 : Number.parseInt(token, 10);
  const [first, second] = tokens.map(weight);
  const valid = (entry: number | undefined): entry is number =>
    entry !== undefined && Number.isInteger(entry) && entry >= 100 && entry <= 900;
  if (!valid(first)) return undefined;
  if (tokens.length === 1) return first;
  return valid(second) && first <= second ? { min: first, max: second } : undefined;
};

const parseStyle = (value: string | undefined): FontStyle | undefined => {
  const style = (value ?? "normal").trim().toLowerCase().split(/\s+/)[0];
  return style === "normal" || style === "italic" || style === "oblique" ? style : undefined;
};

/** Extract `@font-face` rules from one stylesheet, resolving sources against `baseUrl`. */
export function parseFontFaceRules(css: string, baseUrl: string): DeclaredFontFace[] {
  const faces: DeclaredFontFace[] = [];
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const match of withoutComments.matchAll(/@font-face\s*\{([^}]*)\}/gi)) {
    const descriptors = new Map<string, string>();
    for (const declaration of match[1]!.split(";")) {
      const separator = declaration.indexOf(":");
      if (separator < 0) continue;
      descriptors.set(
        declaration.slice(0, separator).trim().toLowerCase(),
        declaration.slice(separator + 1).trim(),
      );
    }
    const family = descriptors.get("font-family");
    const weight = parseWeight(descriptors.get("font-weight"));
    const style = parseStyle(descriptors.get("font-style"));
    const src = descriptors.get("src");
    if (!family || weight === undefined || !style || !src) continue;
    const sources: Array<{ url: string; format: FontFormat }> = [];
    for (const source of src.matchAll(
      /url\(\s*(['"]?)([^'")]+)\1\s*\)(?:\s*format\(\s*([^)]+)\))?/gi,
    )) {
      try {
        const url = new URL(source[2]!.trim(), baseUrl);
        const format = formatFromHint(source[3], url);
        if (url.protocol === "https:" && format) sources.push({ url: url.toString(), format });
      } catch {
        continue;
      }
    }
    sources.sort(
      (left, right) =>
        FORMAT_PREFERENCE.indexOf(left.format) - FORMAT_PREFERENCE.indexOf(right.format),
    );
    const preferred = sources[0];
    if (preferred) {
      faces.push({ family: unquote(family), weight, style, ...preferred, declaredBy: baseUrl });
    }
  }
  return faces;
}

const hostOf = (value: string) => new URL(value).hostname.toLowerCase().replace(/^www\./, "");

const isFirstParty = (url: string, websiteUrl: string): boolean => {
  const site = hostOf(websiteUrl);
  const host = hostOf(url);
  return host === site || host.endsWith(`.${site}`) || site.endsWith(`.${host}`);
};

/** First-party stylesheet links and inline styles from the official page markup. */
function pageStyles(html: string, pageUrl: string): { inline: string[]; links: string[] } {
  const inline = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map(
    (match) => match[1]!,
  );
  const links: string[] = [];
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    if (!/\brel\s*=\s*["']?[^"'>]*\bstylesheet\b/i.test(tag)) continue;
    const href = /\bhref\s*=\s*(["'])(.*?)\1/i.exec(tag)?.[2];
    if (!href) continue;
    try {
      const url = new URL(href, pageUrl);
      if (url.protocol === "https:" && isFirstParty(url.toString(), pageUrl)) {
        if (!links.includes(url.toString())) links.push(url.toString());
      }
    } catch {
      continue;
    }
  }
  return { inline, links: links.slice(0, BRAND_FONT_LIMITS.maxStylesheets) };
}

/** Custom family names named first in the brand's CSS font stacks. */
export function brandFamilies(
  typography: Pick<BrandContext["typography"], "sans" | "mono" | "display">,
): string[] {
  const generic =
    /^(?:ui-[\w-]+|system-ui|sans-serif|serif|monospace|cursive|fantasy|-apple-system|blinkmacsystemfont|arial|helvetica|menlo|sfmono-regular|consolas)$/i;
  return [typography.sans, typography.display, typography.mono]
    .flatMap((stack) => (stack ? stack.split(",").map(unquote) : []))
    .filter((family) => family && !generic.test(family))
    .filter((family, index, values) => values.indexOf(family) === index);
}

const signatureFormat = (data: Uint8Array): FontFormat | undefined => {
  if (data.byteLength < 4) return undefined;
  const signature = String.fromCharCode(data[0]!, data[1]!, data[2]!, data[3]!);
  if (signature === "wOF2") return "woff2";
  if (signature === "wOFF") return "woff";
  if (signature === "OTTO") return "opentype";
  if (signature === "true" || (data[0] === 0 && data[1] === 1 && data[2] === 0 && data[3] === 0)) {
    return "truetype";
  }
  return undefined;
};

const familyMatches = (font: FontkitFont, family: string): boolean => {
  const expected = family.toLowerCase();
  return (
    [font.getName("preferredFamily"), font.familyName]
      .filter((name): name is string => typeof name === "string")
      .map((name) => name.toLowerCase())
      // Optical-size and width cuts extend the family name ("DM Sans 9pt").
      .some((name) => name === expected || name.startsWith(`${expected} `))
  );
};

const weightMatches = (font: FontkitFont, weight: FontWeight): boolean => {
  if (typeof weight === "number") return font["OS/2"]?.usWeightClass === weight;
  const axis = font.variationAxes.wght;
  return axis !== undefined && axis.min <= weight.min && axis.max >= weight.max;
};

const styleMatches = (font: FontkitFont, style: FontStyle): boolean => {
  const selection = font["OS/2"]?.fsSelection;
  const slanted = Boolean(selection?.italic || selection?.oblique);
  return style === "normal" ? !slanted : slanted;
};

/** Licenses whose terms permit web embedding and redistribution with the font. */
const PERMISSIVE_LICENSE =
  /\b(?:scripts\.sil\.org\/OFL|openfontlicense\.org|SIL Open Font License|apache\.org\/licenses|Apache License)\b/i;

/** Embedding permission read from the font's own license and embedding records. */
export function fontEmbeddingEvidence(font: FontkitFont): BrandFontFace["embedding"] {
  if (font["OS/2"]?.fsType.noEmbedding) {
    return { permission: "prohibited", evidence: "OS/2 fsType restricts embedding" };
  }
  const licenseUrl = font.getName("licenseURL");
  const license = font.getName("license");
  for (const value of [licenseUrl, license]) {
    if (value && PERMISSIVE_LICENSE.test(value)) {
      return { permission: "permitted", evidence: value.slice(0, 500) };
    }
  }
  return { permission: "unknown" };
}

/**
 * Decode fetched bytes and confirm they are the declared font. Weight and style
 * are checked when declared; a legacy single web font declares neither.
 */
export function verifyFontFace(
  declared: Pick<DeclaredFontFace, "family" | "format"> &
    Partial<Pick<DeclaredFontFace, "weight" | "style">>,
  data: Uint8Array,
): FontkitFont {
  const signature = signatureFormat(data);
  if (signature !== declared.format) {
    throw new TypeError(`Expected ${declared.format} bytes but found ${signature ?? "unknown"}`);
  }
  const font = decodeFont(data);
  if (!familyMatches(font, declared.family)) {
    throw new TypeError(`Font family ${font.familyName ?? "unknown"} is not ${declared.family}`);
  }
  if (declared.weight !== undefined && !weightMatches(font, declared.weight)) {
    throw new TypeError("Font weight does not match");
  }
  if (declared.style !== undefined && !styleMatches(font, declared.style)) {
    throw new TypeError("Font style does not match");
  }
  return font;
}

const MIME: Record<FontFormat, string> = {
  woff2: "woff2",
  woff: "woff",
  truetype: "ttf",
  opentype: "otf",
};

const cssSafe = (url: string) => !/[\s'"()<>\\]/.test(url);

/**
 * Discover, fetch, verify, and package the brand's declared font faces. Faces
 * are fetched only from stylesheet evidence; a model-suggested URL is never
 * fetched by this resolver.
 */
export async function resolveFontFaces(
  typography: Pick<BrandContext["typography"], "sans" | "mono" | "display">,
  research: Pick<BrandResearch, "officialPageHtml" | "officialPageUrl">,
  options: { client: BrandResearchClient; embedFonts?: boolean },
  signal?: AbortSignal,
): Promise<ResolvedFontFaces> {
  const notes: string[] = [];
  const fetchFont = options.client.fetchFont;
  const families = new Set(brandFamilies(typography).map((family) => family.toLowerCase()));
  if (!fetchFont || !research.officialPageHtml || families.size === 0) return { faces: [], notes };

  const { inline, links } = pageStyles(research.officialPageHtml, research.officialPageUrl);
  const declared = inline.flatMap((css) => parseFontFaceRules(css, research.officialPageUrl));
  for (const link of links) {
    try {
      const sheet = await options.client.fetch(
        { url: link, format: "text", maxLength: BRAND_FONT_LIMITS.maxStylesheetLength },
        signal,
      );
      declared.push(...parseFontFaceRules(sheet.content, sheet.url));
    } catch (error) {
      signal?.throwIfAborted();
      logger.debug("stylesheet-unavailable", { url: link, error: toError(error) });
    }
  }

  const seen = new Set<string>();
  const candidates = declared.filter((face) => {
    if (!families.has(face.family.toLowerCase())) return false;
    const weight =
      typeof face.weight === "number" ? face.weight : `${face.weight.min}-${face.weight.max}`;
    const key = `${face.family.toLowerCase()}|${weight}|${face.style}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (candidates.length > BRAND_FONT_LIMITS.maxFaces) {
    notes.push(
      `Kept the first ${BRAND_FONT_LIMITS.maxFaces} of ${candidates.length} declared faces`,
    );
  }

  const faces: BrandFontFace[] = [];
  let embeddedBytes = 0;
  for (const face of candidates.slice(0, BRAND_FONT_LIMITS.maxFaces)) {
    const label = `${face.family} ${typeof face.weight === "number" ? face.weight : `${face.weight.min}-${face.weight.max}`} ${face.style}`;
    let fetched;
    try {
      fetched = await fetchFont(
        { url: face.url, maxBytes: BRAND_FONT_LIMITS.maxFileBytes },
        signal,
      );
    } catch (error) {
      signal?.throwIfAborted();
      notes.push(`${label}: source unavailable`);
      logger.debug("font-unavailable", { url: face.url, error: toError(error) });
      continue;
    }
    let font: FontkitFont;
    try {
      font = verifyFontFace(face, fetched.data);
    } catch (error) {
      notes.push(`${label}: ${toError(error).message}`);
      continue;
    }
    const sha256 = createHash("sha256").update(fetched.data).digest("hex");
    const embedding = fontEmbeddingEvidence(font);
    const source = face.url;
    const fitsBudget =
      embeddedBytes + fetched.data.byteLength <= BRAND_FONT_LIMITS.maxEmbeddedBytes;
    if (options.embedFonts && embedding.permission === "permitted" && fitsBudget) {
      embeddedBytes += fetched.data.byteLength;
      faces.push({
        family: face.family,
        format: face.format,
        weight: face.weight,
        style: face.style,
        url: `data:font/${MIME[face.format]};base64,${Buffer.from(fetched.data).toString("base64")}`,
        sha256,
        source,
        embedding,
      });
      continue;
    }
    if (options.embedFonts) {
      notes.push(
        `${label}: kept remote (${embedding.permission !== "permitted" ? `embedding ${embedding.permission}` : "embedding budget reached"})`,
      );
    }
    const finalUrl = new URL(fetched.url);
    if (finalUrl.protocol !== "https:" || !cssSafe(fetched.url)) {
      notes.push(`${label}: final location is not a safe HTTPS URL`);
      continue;
    }
    faces.push({
      family: face.family,
      format: face.format,
      weight: face.weight,
      style: face.style,
      url: fetched.url,
      sha256,
      ...(fetched.url !== source ? { source } : {}),
      embedding,
    });
  }
  return { faces, notes };
}
