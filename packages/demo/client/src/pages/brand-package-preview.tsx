import {
  Button,
  formatLabel,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@databricks/appkit-ui/react";
import { toSlugWithOptions, type BrandContext } from "@dbx-tools/shared-core";
import type { BrandPackage, RepairBrandIconRequest } from "@dbx-tools/shared-generator";
import { BrandIcon, BrandProvider, useBrand } from "@dbx-tools/ui/branding/react";
import { downloadFile } from "@dbx-tools/ui-mastra/support";
import { ArrowUpRight, DownloadIcon, LoaderCircle } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

interface BrandAssetPreviewProps {
  source: string;
  label: string;
  className?: string;
}

function BrandAssetPreview({ source, label, className }: BrandAssetPreviewProps) {
  const { resolveAsset } = useBrand();
  const [failedSource, setFailedSource] = useState<string>();
  return failedSource === source ? (
    <span className="text-sm text-muted-foreground">Preview unavailable</span>
  ) : (
    <img
      src={resolveAsset(source)}
      alt={label}
      loading="lazy"
      className={className ?? "max-h-20 max-w-full object-contain"}
      onError={() => setFailedSource(source)}
    />
  );
}

interface BrandPackagePreviewProps {
  /** Optional overview content rendered under the selected brand context. */
  children?: ReactNode;
  brand: BrandContext;
  brandPackage?: BrandPackage;
  pending?: boolean;
  onRepairIcon?: (mode: RepairBrandIconRequest["mode"]) => void;
  repairingIcon?: RepairBrandIconRequest["mode"];
  repairIconError?: string;
}

export function BrandPackagePreview({
  children,
  brand,
  brandPackage,
  pending,
  onRepairIcon,
  repairingIcon,
  repairIconError,
}: BrandPackagePreviewProps) {
  const titleId = useId();
  const assets = [
    { label: "Logo", field: "logo.light", source: brand.assets.logo.light },
    ...(brand.assets.logo.dark
      ? [{ label: "Dark logo", field: "logo.dark", source: brand.assets.logo.dark }]
      : []),
    { label: "Icon", field: "icon.light", source: brand.assets.icon.light },
    ...(brand.assets.icon.dark
      ? [{ label: "Dark icon", field: "icon.dark", source: brand.assets.icon.dark }]
      : []),
    { label: "Favicon", field: "favicon", source: brand.assets.favicon },
  ];
  const colors = Object.entries(brand.colors).flatMap(([name, value]) =>
    typeof value === "string"
      ? [{ name, value }]
      : Object.entries(value).map(([role, color]) => ({ name: `${name}.${role}`, value: color })),
  );
  const jsonLabel = brandPackage ? "package" : "brand";
  const downloadJson = () => {
    const stem = toSlugWithOptions({ maxLength: 60 }, brand.name) || "brand";
    downloadFile(
      `${stem}-${jsonLabel}.json`,
      `${JSON.stringify(brandPackage ?? brand, null, 2)}\n`,
      "application/json;charset=utf-8",
    );
  };

  return (
    <BrandProvider context={brand}>
      <section className="brand-showcase min-w-0" aria-labelledby={titleId}>
        <h2 id={titleId} className="sr-only">
          Brand preview
        </h2>
        {pending ? (
          <p className="mb-2 text-xs text-muted-foreground">
            Showing {brand.name} while research runs
          </p>
        ) : null}
        <Tabs
          key={brandPackage ? "generated" : "built-in"}
          defaultValue="overview"
          className="gap-0"
        >
          <div className="brand-preview-toolbar">
            <TabsList className="brand-preview-tabs" aria-label="Brand details">
              <TabsTrigger value="overview">Overview</TabsTrigger>
              {brandPackage ? <TabsTrigger value="assets">Assets</TabsTrigger> : null}
              <TabsTrigger value="voice">Voice</TabsTrigger>
              {brandPackage ? <TabsTrigger value="sources">Sources</TabsTrigger> : null}
            </TabsList>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="brand-json-download"
              aria-label={`Download ${jsonLabel} JSON`}
              title={`Download ${jsonLabel} JSON`}
              onClick={downloadJson}
            >
              <DownloadIcon className="size-4" aria-hidden="true" />
            </Button>
          </div>

          <TabsContent value="overview" className="brand-preview-panel">
            <div
              className="brand-showcase-identity"
              style={{
                background: brand.colors.surface,
                color: brand.colors.foreground,
                fontFamily: brand.typography.sans,
              }}
            >
              <div className="brand-identity-content">
                <div className="flex items-center gap-3">
                  <BrandIcon mode="light" className="size-9 shrink-0 object-contain" />
                  <span className="text-lg font-semibold tracking-tight">{brand.name}</span>
                </div>
                <div className="space-y-3">
                  <p className="brand-identity-headline">{brand.tagline ?? brand.name}</p>
                  <p className="max-w-2xl text-sm leading-relaxed">{brand.description}</p>
                </div>
                <a
                  href={brand.links.website}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex max-w-full items-center gap-1.5 text-sm underline underline-offset-4 [overflow-wrap:anywhere]"
                >
                  {new URL(brand.links.website).hostname}
                  <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
                </a>
              </div>
              <div
                className="brand-identity-color"
                style={{ background: brand.colors.primary, color: brand.colors.background }}
              >
                {brand.assets.icon.onPrimary === "direct" ? (
                  <BrandIcon mode="light" className="size-14 object-contain" />
                ) : (
                  <div
                    className="flex size-14 items-center justify-center rounded-xl"
                    style={{ background: brand.colors.background }}
                  >
                    <BrandIcon mode="light" className="size-10 object-contain" />
                  </div>
                )}
                <div className="space-y-1 font-mono text-xs">
                  <p>Primary</p>
                  <p>{brand.colors.primary.toUpperCase()}</p>
                </div>
              </div>
            </div>

            <div className="brand-showcase-details">
              <section className="min-w-0 space-y-3" aria-label="Colors">
                <h3 className="text-sm font-semibold">Color palette</h3>
                <div className="brand-color-grid">
                  {colors.map((color) => (
                    <div key={color.name} className="min-w-0 space-y-2">
                      <span className="brand-color-swatch" style={{ background: color.value }} />
                      <div className="min-w-0 text-xs">
                        <p className="[overflow-wrap:anywhere]">{formatLabel(color.name)}</p>
                        <p className="font-mono text-muted-foreground">
                          {color.value.toUpperCase()}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
              <section className="min-w-0 space-y-3" aria-label="Typography">
                <h3 className="text-sm font-semibold">Typography</h3>
                <div className="brand-type-specimen [overflow-wrap:anywhere]">
                  <div style={{ fontFamily: brand.typography.sans }}>
                    <p className="text-4xl tracking-tight">Aa Bb Cc</p>
                    <p className="mt-2 text-xs text-muted-foreground">{brand.typography.sans}</p>
                  </div>
                  <div style={{ fontFamily: brand.typography.mono }}>
                    <p className="text-sm">0123456789 &#123; &#125;</p>
                    <p className="mt-2 text-xs text-muted-foreground">{brand.typography.mono}</p>
                  </div>
                </div>
              </section>
            </div>

            {brand.links.repository ? (
              <nav className="flex flex-wrap gap-x-5 gap-y-2" aria-label="Brand links">
                <a
                  href={brand.links.repository}
                  target="_blank"
                  rel="noreferrer"
                  className="brand-text-link inline-flex items-center gap-1 text-sm"
                >
                  Repository <ArrowUpRight className="size-3.5" aria-hidden="true" />
                </a>
              </nav>
            ) : null}
            {children}
          </TabsContent>

          {brandPackage ? (
            <TabsContent value="assets" className="brand-preview-panel">
              <section className="space-y-4" aria-label="Brand artwork">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Brand artwork</h3>
                  {onRepairIcon ? (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={Boolean(repairingIcon)}
                        onClick={() => onRepairIcon("repair")}
                      >
                        {repairingIcon === "repair" ? (
                          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        ) : null}
                        {repairingIcon === "repair" ? "Repairing icon…" : "Repair icon"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={Boolean(repairingIcon)}
                        onClick={() => onRepairIcon("generate")}
                      >
                        {repairingIcon === "generate" ? (
                          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        ) : null}
                        {repairingIcon === "generate" ? "Generating icon…" : "Generate icon"}
                      </Button>
                    </div>
                  ) : null}
                </div>
                {repairIconError ? (
                  <p className="text-sm text-destructive" role="alert">
                    Could not repair icon: {repairIconError}
                  </p>
                ) : null}
                <div className="brand-showcase-assets">
                  {assets.map((asset) => (
                    <figure key={asset.field} className="min-w-0 space-y-2">
                      <div
                        className="brand-artwork-frame"
                        style={{
                          background: asset.field.endsWith(".dark")
                            ? brand.colors.primary
                            : brand.colors.background,
                        }}
                      >
                        <BrandAssetPreview
                          source={asset.source}
                          label={`${brand.name} ${asset.label}`}
                        />
                      </div>
                      <figcaption className="text-sm">{asset.label}</figcaption>
                    </figure>
                  ))}
                </div>
              </section>
              {brandPackage?.visualReferences.length ? (
                <section className="space-y-6" aria-label="Mobile app references">
                  <h3 className="text-sm font-semibold">Mobile app references</h3>
                  {brandPackage.visualReferences.map((reference) => (
                    <div key={reference.pageUrl} className="min-w-0 space-y-3">
                      <a
                        href={reference.pageUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="brand-text-link inline-flex items-center gap-1.5 text-sm"
                      >
                        {reference.appName}
                        <span className="text-muted-foreground">
                          · {reference.platform === "ios" ? "iOS" : "Android"}
                        </span>
                        <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
                      </a>
                      <div
                        className="brand-mobile-gallery"
                        role="region"
                        aria-label={`${reference.appName} ${reference.platform} images`}
                        tabIndex={0}
                      >
                        {reference.images.map((image, index) => (
                          <figure key={image.url} className="brand-mobile-reference">
                            <BrandAssetPreview
                              source={image.dataUrl ?? image.url}
                              label={`${reference.appName} store reference ${index + 1}`}
                              className="h-56 max-w-64 object-contain"
                            />
                          </figure>
                        ))}
                      </div>
                    </div>
                  ))}
                </section>
              ) : null}
            </TabsContent>
          ) : null}

          <TabsContent value="voice" className="brand-preview-panel">
            <dl className="brand-voice-grid">
              {[
                { label: "Audience", values: brand.voice.audience },
                { label: "Tone", values: brand.voice.tone },
                { label: "Principles", values: brand.voice.principles },
                { label: "Avoid", values: brand.voice.avoid },
              ].map(({ label, values }) => (
                <div key={label} className="space-y-3">
                  <dt className="text-sm font-semibold">{label}</dt>
                  <dd className="text-sm leading-relaxed [overflow-wrap:anywhere]">
                    {values.length ? (
                      <ul className="space-y-2">
                        {values.map((value) => (
                          <li key={value}>{value}</li>
                        ))}
                      </ul>
                    ) : (
                      "Not specified"
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </TabsContent>

          {brandPackage ? (
            <TabsContent value="sources" className="brand-preview-panel">
              <section className="space-y-3" aria-label="Research sources">
                <h3 className="text-sm font-semibold">
                  Research sources ({brandPackage.sources.length})
                </h3>
                {brandPackage.sources.length ? (
                  <ol className="brand-source-list">
                    {brandPackage.sources.map((source) => (
                      <li key={source.url} className="space-y-2 py-4 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                          <span>{new URL(source.url).hostname}</span>
                          <span>{source.fetched ? "Page read" : "Search reference"}</span>
                        </div>
                        <div className="min-w-0 space-y-1">
                          <a
                            href={source.url}
                            target="_blank"
                            rel="noreferrer"
                            className="brand-text-link font-medium [overflow-wrap:anywhere]"
                          >
                            {source.title ?? new URL(source.url).hostname}
                          </a>
                          {source.snippet ? (
                            <p className="text-sm leading-relaxed text-muted-foreground">
                              {source.snippet}
                            </p>
                          ) : null}
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-sm text-muted-foreground">No research sources returned.</p>
                )}
              </section>
            </TabsContent>
          ) : null}
        </Tabs>
      </section>
    </BrandProvider>
  );
}
