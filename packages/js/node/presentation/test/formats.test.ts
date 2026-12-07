import { describe, expect, it } from "bun:test";
import {
  exportPresentationFormat,
  exportPresentationNativeBundle,
  importPresentationNativeBundle,
} from "../src/formats.ts";

const input = {
  document: {
    deck: {
      schemaVersion: 1 as const,
      id: "sample",
      title: "Portable",
      theme: "simple" as const,
      sections: [],
      assets: {},
      revision: 2,
      createdAt: "2026-12-07T00:00:00.000Z",
      updatedAt: "2026-12-07T00:00:00.000Z",
    },
    slides: {},
  },
  assets: { logo: new Uint8Array([1, 2, 3]) },
};

describe("presentation portable formats", () => {
  it("round-trips native objects and authorized asset bytes", () => {
    const restored = importPresentationNativeBundle(exportPresentationNativeBundle(input));
    expect(restored.document).toEqual(input.document);
    expect(restored.assets.logo).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("builds offline HTML with the complete embedded native bundle", async () => {
    const output = await exportPresentationFormat("html", input, {});
    const html = new TextDecoder().decode(output.bytes);
    expect(html).toContain("<!doctype html>");
    expect(html).toContain("presentation-bundle");
    expect(html).not.toMatch(/<script[^>]+src=/i);
  });

  it("uses editable PPTX and injected-browser PDF drivers with fidelity findings", async () => {
    let pdfCalls = 0;
    const pptx = await exportPresentationFormat("pptx", input, {
      pptx: {
        build: async () => ({
          bytes: new Uint8Array([80, 75]),
          nativeElements: 4,
          rasterizedElements: ["shader"],
        }),
      },
    });
    expect(pptx.extension).toBe("pptx");
    expect(pptx.findings[0]).toMatchObject({ code: "pptx_rasterized", objectId: "shader" });
    const pdf = await exportPresentationFormat("pdf", input, {
      pdf: {
        build: async () => {
          pdfCalls += 1;
          return { bytes: new Uint8Array([37, 80, 68, 70]), renderer: "injected-browser" };
        },
      },
    });
    expect(pdf.extension).toBe("pdf");
    expect(pdfCalls).toBe(1);
  });

  it("keeps native and HTML available when optional renderers are missing", async () => {
    await expect(exportPresentationFormat("pptx", input, {})).rejects.toThrow("unavailable");
    await expect(exportPresentationFormat("pdf", input, {})).rejects.toThrow("host-managed");
    expect((await exportPresentationFormat("native", input, {})).bytes.byteLength).toBeGreaterThan(
      0,
    );
  });
});
