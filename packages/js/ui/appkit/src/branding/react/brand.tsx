import {
  type BrandContext,
  brandFontLoads,
  defaultBrandContext,
  type BrandContextInput,
  parseBrandContext,
  type BrandAssetSet,
  selectBrandAsset,
} from "@dbx-tools/shared-core";
import {
  createContext,
  type ImgHTMLAttributes,
  type PropsWithChildren,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from "react";
import {
  applyBrandContext,
  type BrandAssetResolver,
  type BrandFontLoadResult,
  loadBrandFonts,
  resolveBrandAsset,
} from "../browser.ts";

interface BrandState {
  context: BrandContext;
  resolveAsset: BrandAssetResolver;
}

const BrandReactContext = createContext<BrandState>({
  context: defaultBrandContext,
  resolveAsset: resolveBrandAsset,
});

/** Brand input, asset resolver, and document-application behavior for {@link BrandProvider}. */
export interface BrandProviderProps extends PropsWithChildren {
  context?: BrandContextInput;
  resolveAsset?: BrandAssetResolver;
  applyToDocument?: boolean;
  /** Receives per-face outcomes after the current brand's fonts settle. Stale loads are not reported. */
  onFontsLoaded?: (results: BrandFontLoadResult[]) => void;
}

/** Provide a validated brand context to descendant React components. */
export function BrandProvider({
  children,
  context,
  resolveAsset = resolveBrandAsset,
  applyToDocument = false,
  onFontsLoaded,
}: BrandProviderProps) {
  const parsed = useMemo(() => parseBrandContext(context), [context]);
  const value = useMemo(() => ({ context: parsed, resolveAsset }), [parsed, resolveAsset]);

  useEffect(() => {
    if (applyToDocument) applyBrandContext(parsed, { resolveAsset });
  }, [applyToDocument, parsed, resolveAsset]);

  const fonts = useMemo(() => brandFontLoads(parsed.typography), [parsed]);
  const onFontsLoadedRef = useRef(onFontsLoaded);
  onFontsLoadedRef.current = onFontsLoaded;
  useEffect(() => {
    if (fonts.length === 0 || typeof FontFace === "undefined") return;
    const controller = new AbortController();
    let release: (() => void) | undefined;
    void loadBrandFonts(fonts, { signal: controller.signal }).then((loaded) => {
      if (controller.signal.aborted) {
        loaded.release();
        return;
      }
      release = loaded.release;
      onFontsLoadedRef.current?.(loaded.results);
    });
    return () => {
      controller.abort();
      release?.();
    };
  }, [fonts]);

  return <BrandReactContext.Provider value={value}>{children}</BrandReactContext.Provider>;
}

/** Read the active validated brand context and asset resolver. */
export function useBrand(): BrandState {
  return useContext(BrandReactContext);
}

/** Image attributes and light/dark selection used by branded icons and logos. */
export interface BrandImageProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "alt"> {
  alt?: string;
  mode?: "auto" | "light" | "dark";
  /**
   * Surface behind the image. On `primary`, assets recorded as `backed` get the
   * brand background behind them; `direct` assets and page placement render as-is.
   */
  placement?: "page" | "primary";
}

const primaryBacking = {
  backgroundColor: "var(--brand-color-background)",
  borderRadius: "0.25rem",
  padding: "0.125rem",
} as const;

function BrandImage({
  asset,
  alt,
  mode = "auto",
  placement = "page",
  style,
  ...props
}: BrandImageProps & { asset: BrandAssetSet }) {
  const { resolveAsset } = useBrand();
  const light = resolveAsset(asset.light);
  const darkSelection = selectBrandAsset(asset, "dark");
  const dark = resolveAsset(darkSelection.source);
  // Placement and fallback evidence for styling hooks; image pixels are never altered.
  const evidence = {
    ...(asset.onPrimary ? { "data-brand-on-primary": asset.onPrimary } : {}),
    ...(darkSelection.fallback ? { "data-brand-dark-fallback": "" } : {}),
  };
  const backed = placement === "primary" && asset.onPrimary === "backed";
  const imageStyle = backed ? { ...primaryBacking, ...style } : style;

  if (mode !== "auto") {
    return (
      <img
        src={mode === "dark" ? dark : light}
        alt={alt ?? ""}
        style={imageStyle}
        {...evidence}
        {...props}
      />
    );
  }
  return (
    <picture>
      <source media="(prefers-color-scheme: dark)" srcSet={dark} />
      <img src={light} alt={alt ?? ""} style={imageStyle} {...evidence} {...props} />
    </picture>
  );
}

/** Render the active brand icon with automatic light and dark assets. */
export function BrandIcon(props: BrandImageProps) {
  const { context } = useBrand();
  const { alt, ...imageProps } = props;
  return (
    <BrandImage asset={context.assets.icon} alt={alt ?? `${context.name} icon`} {...imageProps} />
  );
}

/** Render the active brand logo with automatic light and dark assets. */
export function BrandLogo(props: BrandImageProps) {
  const { context } = useBrand();
  const { alt, ...imageProps } = props;
  return <BrandImage asset={context.assets.logo} alt={alt ?? context.name} {...imageProps} />;
}
