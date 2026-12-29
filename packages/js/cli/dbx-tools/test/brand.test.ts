import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BrandExportOptionsSchema } from "@dbx-tools/appkit-generator/brand-export";

import { buildProgram } from "../src/brand/cli.ts";

describe("brand CLI", () => {
  it("leaves output unset so the runtime creates a unique temporary directory", () => {
    assert.equal(BrandExportOptionsSchema.parse({}).output, undefined);
  });

  it("keeps font embedding opt-in and forwards the explicit flag", async () => {
    assert.equal(BrandExportOptionsSchema.parse({}).embedFonts, false);
    const received: boolean[] = [];
    await buildProgram("dbx brand", {
      async exportBrandFromPrompt(_prompt, options) {
        received.push(options.embedFonts);
        return {
          outputDirectory: "/tmp/brand",
          brandYamlPath: "/tmp/brand/brand.yaml",
          manifestPath: "/tmp/brand/brand-package.json",
          referenceCount: 0,
        };
      },
      writeProgress: () => undefined,
      writeResult: () => undefined,
    }).parseAsync(["Acme", "--embed-fonts"], { from: "user" });
    assert.deepEqual(received, [true]);
  });

  it("parses a freeform prompt and export options", async () => {
    const calls: unknown[] = [];
    await buildProgram("dbx brand", {
      async exportBrandFromPrompt(prompt, options, callbacks) {
        calls.push({ prompt, options });
        await callbacks?.onProgress?.({
          type: "progress",
          stage: "visuals",
          status: "running",
          message: "Reviewing visual references",
        });
        return {
          outputDirectory: "/tmp/brand",
          brandYamlPath: "/tmp/brand/brand.yaml",
          manifestPath: "/tmp/brand/brand-package.json",
          showcasePath: "/tmp/brand/showcase.html",
          referenceCount: 2,
        };
      },
      writeProgress: (value) => calls.push(value),
      writeResult: (value) => calls.push(value),
    }).parseAsync(
      [
        "A regional coffee company for commuters",
        "--name",
        "Acme Coffee",
        "--output",
        "branding/acme",
        "--profile",
        "TEST",
        "--max-sources",
        "3",
      ],
      { from: "user" },
    );

    assert.deepEqual(calls, [
      {
        prompt: "A regional coffee company for commuters",
        options: {
          name: "Acme Coffee",
          output: "branding/acme",
          profile: "TEST",
          maxSources: 3,
          sourceMaxLength: 8_000,
          embedFonts: false,
          showcase: true,
          force: false,
        },
      },
      "Reviewing visual references",
      {
        root: "/tmp/brand",
        brand: "/tmp/brand/brand.yaml",
        manifest: "/tmp/brand/brand-package.json",
        showcase: "/tmp/brand/showcase.html",
        references: 2,
      },
    ]);
  });
});
