import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BrandColorsSchema } from "@dbx-tools/shared-core";

import { brandPalette } from "./brand-palette.ts";

const role = { fill: "#112233", foreground: "#ffffff" };

void describe("brandPalette", () => {
  void it("lists nested chart and appearance colors as strings", () => {
    const palette = brandPalette(
      BrandColorsSchema.parse({
        chart: {
          baseline: "#000001",
          expected: "#000002",
          range: "#000003",
          categorical: [{ ...role, encoding: { line: "dashed" } }, role],
        },
        appearances: {
          dark: {
            page: role,
            surface: role,
            muted: role,
            border: "#000004",
            focus: "#000005",
            primary: { ...role, hover: role },
          },
        },
      }),
    );
    assert.ok(palette.every(({ value }) => /^#[\da-f]+$/i.test(value)));
    const names = palette.map(({ name }) => name);
    assert.equal(new Set(names).size, names.length);
    assert.ok(names.includes("primary"));
    assert.ok(names.includes("chart.baseline"));
    assert.ok(names.includes("chart.categorical.1.fill"));
    assert.ok(names.includes("appearances.dark.primary.hover.fill"));
    assert.ok(!names.some((name) => name.includes("encoding")));
  });
});
