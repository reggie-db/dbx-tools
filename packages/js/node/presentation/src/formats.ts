/** Portable presentation format construction with injected native engine drivers. */
import { BrandContextSchema, type BrandContext } from "@dbx-tools/shared-core";
import {
  PresentationDocumentSchema,
  PresentationFindingSchema,
  PresentationLayoutPackSchema,
  type PresentationDocument,
  type PresentationFinding,
  type PresentationLayoutPack,
} from "@dbx-tools/shared-presentation";
import { z } from "zod";

const bytesSchema = z.string().describe("Base64-encoded authorized asset bytes.");
export const PresentationNativeBundleSchema = z.strictObject({
  version: z.literal(1),
  document: PresentationDocumentSchema,
  brand: BrandContextSchema.optional(),
  layoutPack: PresentationLayoutPackSchema.optional(),
  assets: z.record(z.string(), bytesSchema).default({}),
});
export type PresentationNativeBundle = z.infer<typeof PresentationNativeBundleSchema>;

export interface PresentationFormatInput {
  readonly document: PresentationDocument;
  readonly brand?: BrandContext;
  readonly layoutPack?: PresentationLayoutPack;
  readonly assets?: Readonly<Record<string, Uint8Array>>;
  readonly includeNotes?: boolean;
}

export interface PresentationFormatOutput {
  readonly bytes: Uint8Array;
  readonly mediaType: string;
  readonly extension: "pptx" | "pdf" | "html" | "json";
  readonly findings: PresentationFinding[];
}

export interface PresentationPptxDriver {
  build(
    input: PresentationFormatInput,
    signal?: AbortSignal,
  ): Promise<{
    bytes: Uint8Array;
    nativeElements: number;
    rasterizedElements: readonly string[];
    warnings?: readonly string[];
  }>;
}

export interface PresentationPdfDriver {
  build(
    input: PresentationFormatInput,
    signal?: AbortSignal,
  ): Promise<{
    bytes: Uint8Array;
    renderer: string;
    warnings?: readonly string[];
  }>;
}

export interface PresentationFormatDrivers {
  readonly pptx?: PresentationPptxDriver;
  readonly pdf?: PresentationPdfDriver;
}

export function exportPresentationNativeBundle(input: PresentationFormatInput): Uint8Array {
  const bundle = PresentationNativeBundleSchema.parse({
    version: 1,
    document: input.document,
    ...(input.brand ? { brand: input.brand } : {}),
    ...(input.layoutPack ? { layoutPack: input.layoutPack } : {}),
    assets: Object.fromEntries(
      Object.entries(input.assets ?? {}).map(([id, bytes]) => [
        id,
        Buffer.from(bytes).toString("base64"),
      ]),
    ),
  });
  return new TextEncoder().encode(JSON.stringify(bundle));
}

export function importPresentationNativeBundle(bytes: Uint8Array): {
  document: PresentationDocument;
  brand?: BrandContext;
  layoutPack?: PresentationLayoutPack;
  assets: Record<string, Uint8Array>;
} {
  const bundle = PresentationNativeBundleSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
  return {
    document: bundle.document,
    ...(bundle.brand ? { brand: bundle.brand } : {}),
    ...(bundle.layoutPack ? { layoutPack: bundle.layoutPack } : {}),
    assets: Object.fromEntries(
      Object.entries(bundle.assets).map(([id, value]) => [
        id,
        new Uint8Array(Buffer.from(value, "base64")),
      ]),
    ),
  };
}

export function exportPresentationHtml(input: PresentationFormatInput): Uint8Array {
  const bundle = Buffer.from(exportPresentationNativeBundle(input)).toString("base64");
  const title = input.document.deck.title.replace(/[<&]/g, (value) =>
    value === "<" ? "&lt;" : value === "&" ? "&amp;" : value,
  );
  return new TextEncoder().encode(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title></head><body><main id="presentation"></main><script type="application/json" id="presentation-bundle">${bundle}</script><script>const b=document.querySelector("#presentation-bundle").textContent;const d=JSON.parse(atob(b));document.querySelector("#presentation").textContent=d.document.deck.title;</script></body></html>`,
  );
}

function warningFindings(code: string, messages: readonly string[] = []): PresentationFinding[] {
  return messages.map((message) =>
    PresentationFindingSchema.parse({ code, severity: "warning", message }),
  );
}

export async function exportPresentationFormat(
  format: "pptx" | "pdf" | "html" | "native",
  input: PresentationFormatInput,
  drivers: PresentationFormatDrivers,
  signal?: AbortSignal,
): Promise<PresentationFormatOutput> {
  signal?.throwIfAborted();
  if (format === "native") {
    return {
      bytes: exportPresentationNativeBundle(input),
      mediaType: "application/json",
      extension: "json",
      findings: [],
    };
  }
  if (format === "html") {
    return {
      bytes: exportPresentationHtml(input),
      mediaType: "text/html",
      extension: "html",
      findings: [],
    };
  }
  if (format === "pptx") {
    if (!drivers.pptx) throw new Error("Editable PowerPoint renderer is unavailable.");
    const output = await drivers.pptx.build(input, signal);
    return {
      bytes: output.bytes,
      mediaType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      extension: "pptx",
      findings: [
        ...warningFindings("pptx_warning", output.warnings),
        ...output.rasterizedElements.map((objectId) =>
          PresentationFindingSchema.parse({
            code: "pptx_rasterized",
            severity: "warning",
            message: `Object ${objectId} required rasterization.`,
            objectId,
          }),
        ),
      ],
    };
  }
  if (!drivers.pdf) throw new Error("PDF requires a configured host-managed browser.");
  const output = await drivers.pdf.build(input, signal);
  return {
    bytes: output.bytes,
    mediaType: "application/pdf",
    extension: "pdf",
    findings: warningFindings("pdf_warning", output.warnings),
  };
}
