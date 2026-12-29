import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { it } from "node:test";
import {
  applyPublishConfig,
  materializeWorkspaceManifest,
  packNpmPackage,
  readNpmArchiveManifest,
  repoRoot,
  vendorWorkspaceDependencies,
} from "@dbx-tools/projen";
import { PACKAGE_IDENTIFIER, PACKAGE_VERSION } from "../index.ts";

it("builds MastraAssistant with only npm, React and Vite, without auth or router overrides", async () => {
  const root = mkdtempSync(join(tmpdir(), "dbx-npm-consumer-"));
  try {
    const source = join(import.meta.dirname, "..");
    const workspace = relative(repoRoot, source);
    const stage = join(root, workspace);
    mkdirSync(stage, { recursive: true });
    writeFileSync(join(stage, "package.json"), "{}");
    const { archives } = vendorWorkspaceDependencies(repoRoot, root, workspace);
    const files = archives.map((specifier) => join(stage, specifier.slice("file:".length)));
    files.push(packNpmPackage(source, stage, process.env.PATH, applyPublishConfig, repoRoot));
    // Serve the actual release archives so npm resolves every transitive dependency itself.
    const packages = new Map(
      files.map((file) => {
        const manifest = readNpmArchiveManifest(file);
        assert.ok(manifest.name && manifest.version);
        return [manifest.name, { file, manifest, version: manifest.version }] as const;
      }),
    );
    const registry = execFileSync("npm", ["config", "get", "registry", "--workspaces=false"], {
      encoding: "utf8",
    }).trim();
    const server = Bun.serve({
      hostname: "127.0.0.1",
      port: 0,
      fetch(request) {
        const url = new URL(request.url);
        const name = decodeURIComponent(url.pathname.slice(1));
        const pkg = packages.get(name);
        if (!pkg) return Response.redirect(new URL(url.pathname.slice(1), registry));
        if (url.search === "?archive") return new Response(Bun.file(pkg.file));
        const dist = { tarball: `${url.href}?archive` };
        return Response.json({
          name,
          "dist-tags": { latest: pkg.version },
          versions: { [pkg.version]: { ...pkg.manifest, dist } },
        });
      },
    });
    try {
      const manifest = materializeWorkspaceManifest(
        {
          name: "npm-consumer",
          private: true,
          dependencies: {
            [PACKAGE_IDENTIFIER]: PACKAGE_VERSION,
            react: "catalog:",
            "react-dom": "catalog:",
            vite: "catalog:",
          },
        },
        JSON.parse(readFileSync(join(repoRoot, "package.json"), "utf8")),
      );
      writeFileSync(join(root, "package.json"), JSON.stringify(manifest));
      writeFileSync(
        join(root, ".npmrc"),
        `${PACKAGE_IDENTIFIER.split("/")[0]}:registry=${server.url}\n`,
      );
      writeFileSync(
        join(root, "index.html"),
        `<script type="module">import { MastraAssistant } from "${PACKAGE_IDENTIFIER}/react"; console.log(MastraAssistant);</script>`,
      );
      const install = Bun.spawn(["npm", "install", "--no-audit", "--no-fund"], {
        cwd: root,
        stderr: "inherit",
        stdout: "ignore",
      });
      assert.equal(await install.exited, 0);
      execFileSync("npm", ["ls", "--all"], { cwd: root, stdio: ["ignore", "ignore", "inherit"] });
      execFileSync("npm", ["exec", "--offline", "--", "vite", "build"], {
        cwd: root,
        stdio: "inherit",
      });
    } finally {
      server.stop(true);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
