import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import {
  applyPublishConfig,
  materializeWorkspaceManifest,
  packNpmPackage,
  readNpmArchiveManifest,
  readPackageManifest,
  repoRoot,
  workspaceDependencyDirectories,
} from "@dbx-tools/projen";
import { PACKAGE_IDENTIFIER, PACKAGE_VERSION } from "../index.ts";

// Serve only local releases. npm must resolve the dependency tree itself, without
// the direct file dependencies and overrides used for AppKit deployments.
function serveWorkspaceArchives(directory: string, registry: string) {
  const packages = new Map(
    workspaceDependencyDirectories(PACKAGE_IDENTIFIER, repoRoot).map((source) => {
      const file = packNpmPackage(
        source,
        directory,
        process.env.PATH,
        applyPublishConfig,
        repoRoot,
      );
      const manifest = readNpmArchiveManifest(file);
      assert.ok(manifest.name && manifest.version);
      return [manifest.name, { file, manifest, version: manifest.version }] as const;
    }),
  );
  assert.ok(packages.has(PACKAGE_IDENTIFIER));
  return Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const url = new URL(request.url);
      const path = url.pathname.slice(1);
      const name = decodeURIComponent(path);
      const pkg = packages.get(name);
      // The external model catalog shares the workspace scope.
      if (!pkg) return Response.redirect(new URL(path, registry));
      if (url.search === "?archive") return new Response(Bun.file(pkg.file));
      const dist = { tarball: `${url.href}?archive` };
      return Response.json({
        name,
        "dist-tags": { latest: pkg.version },
        versions: { [pkg.version]: { ...pkg.manifest, dist } },
      });
    },
  });
}

it("installs a valid npm tree and builds MastraAssistant with only React and Vite", async (t) => {
  const cwd = mkdtempSync(join(tmpdir(), "dbx-npm-consumer-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  // npm config rejects workspace directories. Query it in the consumer itself.
  const registry = execFileSync("npm", ["config", "get", "registry"], { cwd, encoding: "utf8" });
  execFileSync("bun", ["run", "compile"], { cwd: repoRoot, stdio: "inherit" });
  const server = serveWorkspaceArchives(cwd, registry.trim());
  t.after(() => server.stop(true));

  const workspace = readPackageManifest(repoRoot);
  assert.ok(workspace);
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
    workspace,
  );
  writeFileSync(join(cwd, "package.json"), JSON.stringify(manifest));
  writeFileSync(
    join(cwd, ".npmrc"),
    `${PACKAGE_IDENTIFIER.split("/")[0]}:registry=${server.url}\n`,
  );
  writeFileSync(
    join(cwd, "index.html"),
    `<script type="module">
      import { MastraAssistant } from "${PACKAGE_IDENTIFIER}/react";
      console.log(MastraAssistant);
    </script>`,
  );

  // Keep the event loop free to serve npm requests. npm install can succeed
  // with invalid optional peers, so check the entire installed tree separately.
  const install = Bun.spawn(["npm", "install", "--no-audit", "--no-fund"], {
    cwd,
    stderr: "inherit",
    stdout: "ignore",
  });
  assert.equal(await install.exited, 0, "npm install failed");
  execFileSync("npm", ["ls", "--all"], { cwd, stdio: ["ignore", "ignore", "inherit"] });
  execFileSync(join(cwd, "node_modules/.bin/vite"), ["build"], { cwd, stdio: "inherit" });
});
