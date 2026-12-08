import { DEFAULT_BRAND_ASSETS, type BrandContext } from "@dbx-tools/shared-core";
import { dbxToolsAssetDataUrls } from "./generated/assets.ts";

const builtInAssets = new Map<string, string>([
  [DEFAULT_BRAND_ASSETS.icon.light, dbxToolsAssetDataUrls.iconLight],
  [DEFAULT_BRAND_ASSETS.icon.dark, dbxToolsAssetDataUrls.iconDark],
  [DEFAULT_BRAND_ASSETS.logo.light, dbxToolsAssetDataUrls.logoLight],
  [DEFAULT_BRAND_ASSETS.logo.dark, dbxToolsAssetDataUrls.logoDark],
  [DEFAULT_BRAND_ASSETS.favicon, dbxToolsAssetDataUrls.iconLight],
]);

const optionalBrandVariables = [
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
] as const;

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
