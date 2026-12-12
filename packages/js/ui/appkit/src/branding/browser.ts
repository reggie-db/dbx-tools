import {
  DEFAULT_BRAND_ASSETS,
  type BrandAppearanceColors,
  type BrandContext,
  type BrandFontLoad,
} from "@dbx-tools/shared-core";
import { dbxToolsAssetDataUrls } from "./generated/assets.ts";

const builtInAssets = new Map<string, string>([
  [DEFAULT_BRAND_ASSETS.icon.light, dbxToolsAssetDataUrls.iconLight],
  [DEFAULT_BRAND_ASSETS.icon.dark, dbxToolsAssetDataUrls.iconDark],
  [DEFAULT_BRAND_ASSETS.logo.light, dbxToolsAssetDataUrls.logoLight],
  [DEFAULT_BRAND_ASSETS.logo.dark, dbxToolsAssetDataUrls.logoDark],
  [DEFAULT_BRAND_ASSETS.favicon, dbxToolsAssetDataUrls.iconLight],
]);

const appearances = ["light", "dark"] as const;

/** Appearance color tokens published as `--brand-<appearance>-<token>`. */
const appearanceTokens = [
  "page",
  "page-foreground",
  "surface",
  "surface-foreground",
  "muted",
  "muted-foreground",
  "border",
  "focus",
  "primary",
  "primary-foreground",
  "primary-hover",
  "primary-hover-foreground",
  "accent",
  "accent-foreground",
] as const;

type AppearanceToken = (typeof appearanceTokens)[number];

function appearanceValues(colors: BrandAppearanceColors): Partial<Record<AppearanceToken, string>> {
  return {
    page: colors.page.fill,
    "page-foreground": colors.page.foreground,
    surface: colors.surface.fill,
    "surface-foreground": colors.surface.foreground,
    muted: colors.muted.fill,
    "muted-foreground": colors.muted.foreground,
    border: colors.border,
    focus: colors.focus,
    ...(colors.primary
      ? {
          primary: colors.primary.fill,
          "primary-foreground": colors.primary.foreground,
          ...(colors.primary.hover
            ? {
                "primary-hover": colors.primary.hover.fill,
                "primary-hover-foreground": colors.primary.hover.foreground,
              }
            : {}),
        }
      : {}),
    ...(colors.accent
      ? { accent: colors.accent.fill, "accent-foreground": colors.accent.foreground }
      : {}),
  };
}

const optionalBrandVariables = [
  ...appearances.flatMap((appearance) =>
    appearanceTokens.map((token) => `--brand-${appearance}-${token}`),
  ),
  "--brand-font-body-size",
  "--brand-font-body-line-height",
  "--brand-font-body-weight",
  "--brand-font-title-size",
  "--brand-font-title-line-height",
  "--brand-font-title-weight",
  "--brand-font-caption-size",
  "--brand-font-caption-line-height",
  "--brand-font-caption-weight",
  "--brand-control-height",
  "--brand-section-spacing",
  "--brand-chart-baseline",
  "--brand-chart-expected",
  "--brand-chart-range",
];

/** Resolve a brand asset identifier to a browser-loadable URL. */
export type BrandAssetResolver = (source: string) => string;

/** Resolve built-in package asset ids to portable data URLs. */
export const resolveBrandAsset: BrandAssetResolver = (source) =>
  builtInAssets.get(source) ?? source;

/** Convert a validated context to CSS custom properties. */
export function brandCssVariables(context: BrandContext): Record<string, string> {
  const variables: Record<string, string> = {
    "--brand-color-primary": context.colors.primary,
    "--brand-color-primary-hover": context.colors.primaryHover,
    "--brand-color-accent": context.colors.accent,
    "--brand-color-foreground": context.colors.foreground,
    "--brand-color-background": context.colors.background,
    "--brand-color-surface": context.colors.surface,
    "--brand-color-muted": context.colors.muted,
    "--brand-color-border": context.colors.border,
    "--brand-font-sans": context.typography.sans,
    "--brand-font-display": context.typography.display ?? context.typography.sans,
    "--brand-font-mono": context.typography.mono,
  };
  const textStyles = [
    ["body", context.typography.body],
    ["title", context.typography.title],
    ["caption", context.typography.caption],
  ] as const;
  for (const [name, style] of textStyles) {
    if (style?.size !== undefined) variables[`--brand-font-${name}-size`] = `${style.size}px`;
    if (style?.lineHeight !== undefined) {
      variables[`--brand-font-${name}-line-height`] = `${style.lineHeight}px`;
    }
    if (style?.weight !== undefined) {
      variables[`--brand-font-${name}-weight`] = String(style.weight);
    }
  }
  if (context.density?.controlHeight !== undefined) {
    variables["--brand-control-height"] = `${context.density.controlHeight}px`;
  }
  if (context.density?.sectionSpacing !== undefined) {
    variables["--brand-section-spacing"] = `${context.density.sectionSpacing}px`;
  }
  if (context.colors.chart) {
    variables["--brand-chart-baseline"] = context.colors.chart.baseline;
    variables["--brand-chart-expected"] = context.colors.chart.expected;
    variables["--brand-chart-range"] = context.colors.chart.range;
  }
  for (const appearance of appearances) {
    const colors = context.colors.appearances?.[appearance];
    if (!colors) continue;
    for (const [token, value] of Object.entries(appearanceValues(colors))) {
      variables[`--brand-${appearance}-${token}`] = value;
    }
  }
  return variables;
}

/** Document, root element, asset, title, and favicon behavior for applying a brand. */
export interface ApplyBrandContextOptions {
  root?: HTMLElement;
  document?: Document;
  resolveAsset?: BrandAssetResolver;
  updateTitle?: boolean;
  updateFavicon?: boolean;
}

/** Apply tokens and optional page metadata to a browser document. */
export function applyBrandContext(
  context: BrandContext,
  options: ApplyBrandContextOptions = {},
): void {
  const documentRef = options.document ?? globalThis.document;
  const root = options.root ?? documentRef?.documentElement;
  const variables = brandCssVariables(context);
  for (const name of optionalBrandVariables) {
    if (!(name in variables)) root?.style.removeProperty(name);
  }
  for (const [name, value] of Object.entries(variables)) {
    root?.style.setProperty(name, value);
  }
  // Detection flag for the `brand-bridge.css` tag selector: setting
  // `data-brand` activates the `:root[data-brand]` token remap. Until a
  // brand is applied the bridge is inert, so default AppKit is untouched.
  root?.setAttribute("data-brand", context.name);
  if (context.typography.display) root?.setAttribute("data-brand-display", "");
  else root?.removeAttribute("data-brand-display");
  // Presence flags scope each complete appearance group in `brand-bridge.css`.
  for (const appearance of appearances) {
    if (context.colors.appearances?.[appearance]) {
      root?.setAttribute(`data-brand-${appearance}`, "");
    } else {
      root?.removeAttribute(`data-brand-${appearance}`);
    }
  }

  if (documentRef && options.updateTitle !== false) documentRef.title = context.name;
  if (!documentRef || options.updateFavicon === false) return;

  const resolveAsset = options.resolveAsset ?? resolveBrandAsset;
  let favicon = documentRef.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!favicon) {
    favicon = documentRef.createElement("link");
    favicon.rel = "icon";
    documentRef.head.append(favicon);
  }
  favicon.href = resolveAsset(context.assets.favicon);
}

/** Outcome of registering one declared font file. */
export interface BrandFontLoadResult {
  /** Font file that was requested. */
  font: BrandFontLoad;
  /** `loaded` when the browser decoded and registered the face; otherwise the stack is used. */
  status: "loaded" | "failed";
  /** Failure reason when the face was not registered. */
  error?: Error;
}

/** Host objects used by {@link loadBrandFonts}; defaults come from the global scope. */
export interface LoadBrandFontsOptions {
  /** Font set that receives loaded faces. Defaults to `document.fonts`. */
  fonts?: FontFaceSet;
  /** `FontFace` constructor. Defaults to the global constructor. */
  FontFace?: typeof FontFace;
  /** Fetch used for faces whose integrity must be verified. Defaults to global fetch. */
  fetch?: typeof fetch;
  /** Digest implementation. Defaults to `crypto.subtle`. */
  subtle?: SubtleCrypto;
  /** Abort pending loads; aborted faces are never registered. */
  signal?: AbortSignal;
}

/** Registered faces from one {@link loadBrandFonts} call. */
export interface LoadedBrandFonts {
  /** One result per requested font, in request order. */
  results: BrandFontLoadResult[];
  /** Remove every face this call registered. Faces that finish loading later are not registered. */
  release(): void;
}

function base64Bytes(dataUrl: string): ArrayBuffer {
  const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes.buffer;
}

async function verifiedFontBytes(
  font: BrandFontLoad & { sha256: string },
  options: Required<Pick<LoadBrandFontsOptions, "fetch" | "subtle">>,
  signal: AbortSignal | undefined,
): Promise<ArrayBuffer> {
  let bytes: ArrayBuffer;
  if (font.url.startsWith("data:")) {
    bytes = base64Bytes(font.url);
  } else {
    const response = await options.fetch(font.url, {
      credentials: "omit",
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) throw new Error(`Font request failed with HTTP ${response.status}`);
    bytes = await response.arrayBuffer();
  }
  const digest = new Uint8Array(await options.subtle.digest("SHA-256", bytes));
  const hex = [...digest].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  if (hex !== font.sha256) throw new Error("Font bytes do not match the declared SHA-256 digest");
  return bytes;
}

/**
 * Register each declared brand font with its weight and style descriptors.
 * Faces with a recorded SHA-256 are fetched, verified, and constructed from
 * the verified bytes; a decode or load failure leaves the CSS stack in use.
 */
export async function loadBrandFonts(
  fonts: readonly BrandFontLoad[],
  options: LoadBrandFontsOptions = {},
): Promise<LoadedBrandFonts> {
  const fontSet = options.fonts ?? globalThis.document?.fonts;
  const FontFaceConstructor = options.FontFace ?? globalThis.FontFace;
  const owned: FontFace[] = [];
  let released = false;
  const release = () => {
    released = true;
    for (const face of owned.splice(0)) fontSet?.delete(face);
  };
  if (!fontSet || !FontFaceConstructor) {
    const error = new Error("Font loading is unavailable");
    return { results: fonts.map((font) => ({ font, status: "failed", error })), release };
  }
  const host = {
    fetch: options.fetch ?? globalThis.fetch.bind(globalThis),
    subtle: options.subtle ?? globalThis.crypto.subtle,
  };
  const results = await Promise.all(
    fonts.map(async (font): Promise<BrandFontLoadResult> => {
      try {
        const descriptors: FontFaceDescriptors = {
          ...(font.weight ? { weight: font.weight } : {}),
          ...(font.style ? { style: font.style } : {}),
        };
        const source = font.sha256
          ? await verifiedFontBytes({ ...font, sha256: font.sha256 }, host, options.signal)
          : `url("${font.url}") format("${font.format}")`;
        options.signal?.throwIfAborted();
        const face = new FontFaceConstructor(font.family, source, descriptors);
        await face.load();
        options.signal?.throwIfAborted();
        if (released) throw new Error("Font loading was released");
        fontSet.add(face);
        owned.push(face);
        return { font, status: "loaded" };
      } catch (error) {
        return {
          font,
          status: "failed",
          error: error instanceof Error ? error : new Error(String(error)),
        };
      }
    }),
  );
  return { results, release };
}
