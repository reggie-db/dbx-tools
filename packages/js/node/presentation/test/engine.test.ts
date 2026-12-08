import { afterEach, describe, expect, it } from "bun:test";
import { access, chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  PRESENTATION_ENGINE_NAME,
  PRESENTATION_ENGINE_REVISION,
  PRESENTATION_ENGINE_TAG,
  ensurePresentationEngine,
  ensurePresentationEngineCommand,
} from "../src/engine.ts";
import { createPresentationFiles } from "../src/saved-files.ts";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function installedFixture(homeDirectory: string): Promise<string> {
  const root = join(
    homeDirectory,
    `.${PRESENTATION_ENGINE_NAME}`,
    "releases",
    PRESENTATION_ENGINE_TAG,
    PRESENTATION_ENGINE_NAME,
  );
  const executable = join(root, "bin", PRESENTATION_ENGINE_NAME);
  await mkdir(dirname(executable), { recursive: true });
  for (const path of ["apps/cli/dist", "resources", "contracts", "skills"]) {
    await mkdir(join(root, path), { recursive: true });
  }
  await writeFile(executable, "#!/bin/sh\nexit 0\n");
  await chmod(executable, 0o755);
  await writeFile(join(root, "apps/cli/dist/main.mjs"), "export {};\n");
  for (const file of [
    "describe.json",
    "manifest.json",
    "mcp-tools.json",
    "openapi.json",
    "llms.txt",
    "llms-full.txt",
  ]) {
    await writeFile(join(root, "contracts", file), "{}\n");
  }
  await writeFile(
    join(root, "release.json"),
    `${JSON.stringify(
      {
        formatVersion: 1,
        name: PRESENTATION_ENGINE_NAME,
        version: PRESENTATION_ENGINE_TAG.slice(1),
        revision: PRESENTATION_ENGINE_REVISION,
        platform: process.platform,
        architecture: process.arch,
        entrypoints: { cli: "bin/dbx-slides", skills: "skills" },
        contracts: {
          describe: "contracts/describe.json",
          manifest: "contracts/manifest.json",
          mcpTools: "contracts/mcp-tools.json",
          openapi: "contracts/openapi.json",
          llms: "contracts/llms.txt",
          llmsFull: "contracts/llms-full.txt",
        },
        mcp: {
          runtimeSchemaDialect: "http://json-schema.org/draft-07/schema#",
          repeatedInputSchemas: "ref",
        },
      },
      null,
      2,
    )}\n`,
  );
  return executable;
}

describe("presentation engine acquisition", () => {
  it("does not acquire the engine when the saved-file factory is created", async () => {
    const homeDirectory = await mkdtemp(join(tmpdir(), "presentation-engine-lazy-"));
    roots.push(homeDirectory);
    createPresentationFiles({
      deckDirectory: join(homeDirectory, "decks", "default"),
      cwd: homeDirectory,
      engineHomeDirectory: homeDirectory,
    });
    await expect(access(join(homeDirectory, `.${PRESENTATION_ENGINE_NAME}`))).rejects.toThrow();
  });

  it("reuses a valid installed package without resolving another download", async () => {
    const homeDirectory = await mkdtemp(join(tmpdir(), "presentation-engine-reuse-"));
    roots.push(homeDirectory);
    const expected = await installedFixture(homeDirectory);
    const originalFetch = globalThis.fetch;
    globalThis.fetch = () => {
      throw new Error("a valid installed package must not resolve another download");
    };
    try {
      await expect(ensurePresentationEngine({ homeDirectory })).resolves.toEqual({
        root: join(
          homeDirectory,
          `.${PRESENTATION_ENGINE_NAME}`,
          "releases",
          PRESENTATION_ENGINE_TAG,
        ),
        binDir: dirname(expected),
        path: expected,
      });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("invokes the released CLI module through the active Bun runtime", async () => {
    const homeDirectory = await mkdtemp(join(tmpdir(), "presentation-engine-command-"));
    roots.push(homeDirectory);
    const executable = await installedFixture(homeDirectory);

    await expect(ensurePresentationEngineCommand({ homeDirectory })).resolves.toEqual({
      command: process.execPath,
      args: [join(dirname(dirname(executable)), "apps", "cli", "dist", "main.mjs")],
    });
  });

  it("reports acquisition failure once and reuses the failed lazy resolution", async () => {
    const homeDirectory = await mkdtemp(join(tmpdir(), "presentation-engine-failure-"));
    roots.push(homeDirectory);
    const files = createPresentationFiles({
      deckDirectory: join(homeDirectory, "decks", "default"),
      cwd: homeDirectory,
      engineHomeDirectory: homeDirectory,
    });
    const originalFetch = globalThis.fetch;
    let downloads = 0;
    globalThis.fetch = async () => {
      downloads += 1;
      return new Response("unavailable", { status: 503 });
    };
    try {
      await expect(files.list()).rejects.toThrow("binary download failed (503)");
      await expect(files.list()).rejects.toThrow("binary download failed (503)");
      expect(downloads).toBe(1);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
