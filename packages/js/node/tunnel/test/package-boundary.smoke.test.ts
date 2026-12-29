import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import packageManifest from "../package.json";

describe("framework-neutral package boundary", () => {
  it("loads a standalone consumer without AppKit or Databricks credentials", async () => {
    const directory = await mkdtemp(join(tmpdir(), "tunnel-consumer-"));
    try {
      assert.equal(Object.hasOwn(packageManifest.dependencies, "@databricks/appkit"), false);
      assert.equal(Object.hasOwn(packageManifest.dependencies, "@dbx-tools/appkit"), false);
      const entrypoint = join(directory, "consumer.ts");
      const packageEntrypoint = fileURLToPath(new URL("../index.ts", import.meta.url));
      const standaloneEntrypoint = fileURLToPath(
        new URL("../index.standalone.ts", import.meta.url),
      );
      await writeFile(
        entrypoint,
        [
          `import { resolvePortrConfig, resolveAuthGateConfig } from ${JSON.stringify(packageEntrypoint)};`,
          `import { resolveTunnelOptions } from ${JSON.stringify(standaloneEntrypoint)};`,
          'if (resolveTunnelOptions({}).transport !== "portr") throw new Error("Invalid standalone options");',
          'const route = resolvePortrConfig({ publicDomain: "consumer.example.com", token: "fixture", port: 5173 });',
          'if (route?.port !== 5173 || resolveAuthGateConfig({}).storage !== "auto") throw new Error("Invalid standalone configuration");',
          'process.stdout.write("standalone consumer loaded");',
        ].join("\n"),
      );
      const bundled = await Bun.build({
        entrypoints: [entrypoint],
        outdir: directory,
        target: "bun",
        external: ["@dbx-tools/email"],
        plugins: [
          {
            name: "no-appkit-runtime",
            setup(builder) {
              builder.onResolve(
                { filter: /^@(?:databricks\/appkit|dbx-tools\/appkit)(?:\/|$)/ },
                ({ path, kind }) => {
                  if (kind === "dynamic-import") return { path, external: true };
                  throw new Error(`Standalone tunnel imports AppKit: ${path}`);
                },
              );
            },
          },
        ],
      });
      assert.equal(bundled.success, true, bundled.logs.map(String).join("\n"));
      const executable = bundled.outputs.find((output) => output.kind === "entry-point");
      assert.ok(executable);
      const child = Bun.spawn([process.execPath, executable.path], {
        env: { HOME: directory, PATH: process.env.PATH, NODE_ENV: "test" },
        stdout: "pipe",
        stderr: "pipe",
      });
      const [exitCode, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      assert.equal(exitCode, 0, stderr);
      assert.equal(stdout, "standalone consumer loaded");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
