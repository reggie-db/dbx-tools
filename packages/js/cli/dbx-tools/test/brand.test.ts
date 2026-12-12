import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import type { BrandResearch } from "@dbx-tools/appkit-generator";
import { BrandContextSchema } from "@dbx-tools/shared-core";
import type { BrandPackage } from "@dbx-tools/shared-generator";
import { BrandPackageSchema } from "@dbx-tools/shared-generator";
import { parse } from "yaml";

import { buildProgram } from "../src/brand/cli.ts";
import { writeBrandPackage } from "../src/brand/export.ts";
import { BrandExportOptionsSchema } from "../src/brand/options.ts";

const brandPackage: BrandPackage = {
  brand: {
    schemaVersion: "1",
    name: "Acme",
    shortName: "Acme",
    tagline: "Tools for careful builders.",
    description: "Acme makes tools for application engineering teams.",
    colors: {
      primary: "#102A43",
      primaryHover: "#0B5CAD",
      accent: "#00A972",
      foreground: "#102A43",
      background: "#FFFFFF",
      surface: "#F5F7FA",
      muted: "#52667A",
      border: "#D8E0E8",
    },
    typography: {
      sans: "'Inter', ui-sans-serif, system-ui, sans-serif",
      mono: "'IBM Plex Mono', ui-monospace, monospace",
    },
    voice: {
      audience: ["application engineers"],
      tone: ["direct"],
      principles: ["Lead with the result."],
      avoid: ["unsupported claims"],
    },
    assets: {
      icon: { light: "https://acme.example/icon.svg" },
      logo: { light: "https://acme.example/logo.svg" },
      favicon: "https://acme.example/favicon.ico",
    },
    links: {
      website: "https://acme.example/",
      documentation: "https://acme.example/docs",
    },
    extensions: {},
  },
  sources: [
    {
      url: "https://acme.example/",
      title: "Acme",
      fetched: true,
    },
  ],
  visualReferences: [
    {
      platform: "ios",
      appName: "Acme Mobile",
      pageUrl: "https://apps.apple.com/us/app/acme/id123",
      images: [
        {
          url: "https://images.example/acme.png",
          contentType: "image/png",
        },
      ],
    },
  ],
};

const research: BrandResearch = {
  answer: "Acme reference evidence",
  model: "databricks-gemini",
  officialPageUrl: "https://acme.example/",
  sources: [
    {
      url: "https://acme.example/",
      title: "Acme",
      fetched: true,
      content: "Acme source",
    },
  ],
  visualReferences: [
    {
      platform: "ios",
      appName: "Acme Mobile",
      pageUrl: "https://apps.apple.com/us/app/acme/id123",
      images: [
        {
          url: "https://images.example/acme.png",
          contentType: "image/png",
          data: new Uint8Array([137, 80, 78, 71]),
        },
      ],
    },
  ],
};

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

  it("writes brand.yaml and downloaded mobile references", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "dbx-brand-"));
    try {
      const result = await writeBrandPackage({
        outputDirectory: root,
        prompt: "Acme",
        brandPackage,
        research,
        showcase: true,
      });
      const yaml = parse(await readFile(result.brandYamlPath, "utf8")) as {
        name: string;
      };
      const manifest = JSON.parse(await readFile(result.manifestPath, "utf8")) as {
        visualReferences: Array<{ images: Array<{ localPath?: string }> }>;
      };
      const localPath = manifest.visualReferences[0]?.images[0]?.localPath;
      const showcase = await readFile(result.showcasePath!, "utf8");

      assert.equal(yaml.name, "Acme");
      assert.match(showcase, /aria-label="Desktop website mockup"/);
      assert.match(showcase, /aria-label="Mobile website mockup"/);
      assert.match(showcase, /--primary: #102A43/);
      assert.match(showcase, /\.\/references\/ios\/acme-mobile-1\.png/);
      assert.equal(localPath, "./references/ios/acme-mobile-1.png");
      assert.deepEqual(
        new Uint8Array(await readFile(path.join(root, localPath!))),
        new Uint8Array([137, 80, 78, 71]),
      );
      assert.equal(result.referenceCount, 1);
      await assert.rejects(
        writeBrandPackage({
          outputDirectory: root,
          prompt: "Acme",
          brandPackage,
          research,
        }),
        /--force/,
      );
      const staleReference = path.join(root, "references", "ios", "stale.png");
      await writeFile(staleReference, new Uint8Array([1]));
      await writeBrandPackage({
        outputDirectory: root,
        prompt: "Acme",
        brandPackage,
        research,
        force: true,
      });
      await assert.rejects(readFile(staleReference), { code: "ENOENT" });
      await assert.rejects(readFile(result.showcasePath!), { code: "ENOENT" });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("round-trips extended packages and shows only the actual variants and faces", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "dbx-brand-"));
    const fontBytes = Buffer.from("font bytes");
    const extended: BrandPackage = {
      ...brandPackage,
      brand: {
        ...brandPackage.brand,
        colors: {
          ...brandPackage.brand.colors,
          appearances: {
            light: {
              page: { fill: "#FFFFFF", foreground: "#102A43" },
              surface: { fill: "#F5F7FA", foreground: "#102A43" },
              muted: { fill: "#E9EEF3", foreground: "#52667A" },
              border: "#D8E0E8",
              focus: "#0B5CAD",
              primary: { fill: "#102A43", foreground: "#FFFFFF" },
            },
          },
        },
        assets: {
          icon: {
            light: "https://acme.example/icon.svg",
            onPrimary: "backed",
            availability: {
              light: { status: "verified", source: "https://acme.example/icon.svg" },
              dark: { status: "absent" },
            },
          },
          logo: {
            light: "https://acme.example/logo.svg",
            dark: "https://acme.example/logo-dark.svg",
            availability: { light: { status: "verified" }, dark: { status: "verified" } },
          },
          favicon: "https://acme.example/favicon.ico",
        },
        typography: {
          ...brandPackage.brand.typography,
          faces: [
            {
              family: "Inter",
              url: `data:font/woff2;base64,${fontBytes.toString("base64")}`,
              format: "woff2",
              weight: 700,
              style: "italic",
              sha256: "b".repeat(64),
              source: "https://acme.example/fonts/inter-700-italic.woff2",
              embedding: {
                permission: "permitted",
                evidence: "https://acme.example/fonts/OFL.txt",
              },
            },
            {
              family: "Inter",
              url: "https://acme.example/fonts/inter-400.woff2",
              format: "woff2",
              weight: 400,
              style: "normal",
              sha256: "c".repeat(64),
              embedding: { permission: "unknown" },
            },
          ],
        },
      },
    };
    try {
      const result = await writeBrandPackage({
        outputDirectory: root,
        prompt: "Acme",
        brandPackage: extended,
        research,
        showcase: true,
      });
      const yaml = BrandContextSchema.parse(parse(await readFile(result.brandYamlPath, "utf8")));
      assert.deepEqual(yaml, BrandContextSchema.parse(extended.brand));
      const {
        prompt: _prompt,
        generatedAt: _generatedAt,
        ...manifest
      } = JSON.parse(await readFile(result.manifestPath, "utf8")) as Record<string, unknown>;
      assert.deepEqual(BrandPackageSchema.parse(manifest).brand, yaml);
      const showcase = await readFile(result.showcasePath!, "utf8");
      assert.match(
        showcase,
        /@font-face \{ font-family: "Inter"; src: url\("data:font\/woff2;base64,[^"]+"\) format\("woff2"\); font-weight: 700; font-style: italic;/,
      );
      assert.match(showcase, /Inter 700 italic \/ embedded \/ embedding permitted/);
      assert.match(showcase, /Inter 400 normal \/ remote \/ embedding unknown/);
      assert.match(showcase, /Not declared; native dark neutrals apply\./);
      assert.match(showcase, /No dark icon variant \(absent\); light artwork shown\./);
      assert.match(showcase, /Dark logo \(verified\)/);
      assert.match(showcase, /logo-dark\.svg/);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
