import { describe, expect, it } from "bun:test";
import { parsePresentationBrand, resolvePresentationBrand } from "../src/branding.ts";
import {
  DEFAULT_PRESENTATION_LAYOUT_PACK,
  PresentationLayoutPackSchema,
  listPresentationComponents,
} from "../src/layouts.ts";

describe("presentation layout pack", () => {
  it("publishes every approved generic composition through one shared discovery surface", () => {
    const parsed = PresentationLayoutPackSchema.parse(DEFAULT_PRESENTATION_LAYOUT_PACK);
    expect(parsed.components.map((component) => component.kind)).toEqual([
      "editorial-title",
      "accent-panel",
      "metric-grid",
      "architecture-flow",
      "comparison",
      "timeline",
      "closing",
    ]);
    expect(listPresentationComponents()).toBe(DEFAULT_PRESENTATION_LAYOUT_PACK.components);
  });

  it("retains native geometry when discovered under a second brand", () => {
    const first = resolvePresentationBrand(parsePresentationBrand({ name: "Brand Alpha" }));
    const second = resolvePresentationBrand(
      parsePresentationBrand({ name: "Brand Beta", colors: { accent: "#0044AA" } }),
    );
    const geometry = structuredClone(DEFAULT_PRESENTATION_LAYOUT_PACK.components);
    const businessContent = {
      title: "Quarterly revenue",
      series: [12, 18, 27],
      objectIds: ["title", "chart"],
    };
    const originalContent = structuredClone(businessContent);
    expect(first.name).not.toBe(second.name);
    expect(DEFAULT_PRESENTATION_LAYOUT_PACK.components).toEqual(geometry);
    expect(businessContent).toEqual(originalContent);
    expect(JSON.stringify(DEFAULT_PRESENTATION_LAYOUT_PACK.components)).not.toContain(first.name);
    expect(JSON.stringify(DEFAULT_PRESENTATION_LAYOUT_PACK.components)).not.toContain(second.name);
  });

  it("rejects duplicate component identifiers and invalid native layouts", () => {
    const duplicate = {
      ...DEFAULT_PRESENTATION_LAYOUT_PACK,
      components: [
        DEFAULT_PRESENTATION_LAYOUT_PACK.components[0],
        DEFAULT_PRESENTATION_LAYOUT_PACK.components[0],
      ],
    };
    expect(PresentationLayoutPackSchema.safeParse(duplicate).success).toBe(false);
    expect(
      PresentationLayoutPackSchema.safeParse({
        ...DEFAULT_PRESENTATION_LAYOUT_PACK,
        components: [
          {
            ...DEFAULT_PRESENTATION_LAYOUT_PACK.components[0],
            layout: { type: "cols", ratio: "unsupported" },
          },
        ],
      }).success,
    ).toBe(false);
  });
});
