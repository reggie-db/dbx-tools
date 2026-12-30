import assert from "node:assert/strict";
import { execFile, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { bunExecutable } from "@dbx-tools/core";

const run = promisify(execFile);
const INSTALLER = fileURLToPath(new URL("../src/_install.ts", import.meta.url));

interface FakePackage {
  readonly name: string;
  readonly version: string;
}

const PACKAGES: readonly FakePackage[] = [
  { name: "dbx-fake-a", version: "1.0.0" },
  { name: "dbx-fake-a", version: "1.1.0" },
  { name: "dbx-fake-b", version: "1.0.0" },
  { name: "@dbx-fake/c", version: "1.0.0" },
];

let workspace: string;
let server: Server;
let registry: string;
const requests: string[] = [];

function tarball(directory: string, { name, version }: FakePackage): string {
  const source = join(directory, `${name.replace("/", "+")}-${version}`, "package");
  mkdirSync(source, { recursive: true });
  writeFileSync(
    join(source, "package.json"),
    JSON.stringify({ name, version, main: "index.js", type: "commonjs" }),
  );
  writeFileSync(
    join(source, "index.js"),
    `module.exports = ${JSON.stringify(`${name}@${version}`)};\n`,
  );
  const archive = join(directory, `${name.replace("/", "+")}-${version}.tgz`);
  execFileSync("tar", ["-czf", archive, "-C", join(source, ".."), "package"]);
  return archive;
}

before(async () => {
  workspace = mkdtempSync(join(tmpdir(), "dbx-cli-feature-smoke-"));
  const archives = new Map(
    PACKAGES.map((pkg) => [`${pkg.name}@${pkg.version}`, tarball(workspace, pkg)]),
  );
  server = createServer((request, response) => {
    const path = decodeURIComponent(
      new URL(request.url ?? "/", "http://localhost").pathname.slice(1),
    );
    requests.push(path);
    const archive = path.match(/^(.+)\/-\/.+-(\d+\.\d+\.\d+)\.tgz$/);
    if (archive) {
      const file = archives.get(`${archive[1]}@${archive[2]}`);
      if (!file) return void response.writeHead(404).end();
      return void response.writeHead(200).end(readFileSync(file));
    }
    const versions = PACKAGES.filter((pkg) => pkg.name === path);
    if (versions.length === 0) return void response.writeHead(404).end("{}");
    const latest = versions.at(-1)!.version;
    response.writeHead(200, { "content-type": "application/json" }).end(
      JSON.stringify({
        name: path,
        "dist-tags": { latest },
        versions: Object.fromEntries(
          versions.map(({ version }) => [
            version,
            {
              name: path,
              version,
              dist: { tarball: `${registry}${path}/-/${path.split("/").at(-1)}-${version}.tgz` },
            },
          ]),
        ),
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  registry = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  rmSync(workspace, { recursive: true, force: true });
});

function optionalPeers(peers: Record<string, string>): Record<string, { optional: true }> {
  return Object.fromEntries(Object.keys(peers).map((name) => [name, { optional: true }]));
}

function fakeCli(name: string, peers: Record<string, string>): string {
  const root = join(workspace, name, "node_modules", "fake-dbx-cli");
  mkdirSync(join(root, "src"), { recursive: true });
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({
      name: "fake-dbx-cli",
      version: "1.0.0",
      type: "module",
      peerDependencies: peers,
      peerDependenciesMeta: optionalPeers(peers),
      devDependencies: { "dbx-fake-unpublished-dev": "9.9.9" },
    }),
  );
  writeFileSync(
    join(root, "src", "ensure.ts"),
    [
      `import { ensurePackages } from ${JSON.stringify(INSTALLER)};`,
      `await ensurePackages(process.argv.slice(2), { root: ${JSON.stringify(root)} });`,
    ].join("\n"),
  );
  writeFileSync(
    join(root, "src", "main.ts"),
    [
      `const relaunched = process.env.DBX_TOOLS_CLI_PACKAGES_RELAUNCHED ?? "first";`,
      `const { preparePackages } = await import(${JSON.stringify(INSTALLER)});`,
      `await preparePackages(["dbx-fake-a", "@dbx-fake/c"], { root: ${JSON.stringify(root)} });`,
      `const { fake } = await import("./static.mjs");`,
      `console.log(fake, relaunched, process.env.DBX_TOOLS_CLI_PACKAGES_RELAUNCHED ?? "cleared");`,
    ].join("\n"),
  );
  writeFileSync(
    join(root, "src", "static.mjs"),
    [
      `import a from "dbx-fake-a";`,
      `import c from "@dbx-fake/c";`,
      `export const fake = [a, c].join(",");`,
    ].join("\n"),
  );
  writeFileSync(
    join(root, "src", "use.mjs"),
    [
      `import { createRequire } from "node:module";`,
      `const require = createRequire(import.meta.url);`,
      `console.log(process.argv.slice(2).map((name) => require(name)).join(","));`,
    ].join("\n"),
  );
  return root;
}

function ensure(root: string, ...packages: string[]) {
  return run(bunExecutable(), [join(root, "src", "ensure.ts"), ...packages], {
    cwd: root,
    env: { ...process.env, npm_config_registry: registry, NPM_CONFIG_REGISTRY: registry },
  });
}

async function resolved(root: string, ...packages: string[]): Promise<string> {
  const { stdout } = await run(bunExecutable(), [join(root, "src", "use.mjs"), ...packages], {
    cwd: root,
  });
  return stdout.trim();
}

function downloads(): string[] {
  return requests.filter((path) => path.endsWith(".tgz"));
}

describe("lazy command package installation with Bun", () => {
  it("installs concurrent requests once, then reuses the installation", async () => {
    const root = fakeCli("concurrent", {
      "dbx-fake-a": "1.0.0",
      "dbx-fake-b": "1.0.0",
      "@dbx-fake/c": "1.0.0",
    });
    const before = downloads().length;

    await Promise.all(
      Array.from({ length: 4 }, () => ensure(root, "dbx-fake-a", "dbx-fake-b", "@dbx-fake/c")),
    );

    assert.equal(
      await resolved(root, "dbx-fake-a", "dbx-fake-b", "@dbx-fake/c"),
      "dbx-fake-a@1.0.0,dbx-fake-b@1.0.0,@dbx-fake/c@1.0.0",
    );
    assert.equal(downloads().length - before, 3);
    const installed = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as {
      devDependencies: Record<string, string>;
    };
    assert.deepEqual(Object.keys(installed.devDependencies).sort(), [
      "@dbx-fake/c",
      "dbx-fake-a",
      "dbx-fake-b",
    ]);
    assert.ok(requests.every((path) => !path.includes("unpublished-dev")));

    const settled = requests.length;
    await ensure(root, "dbx-fake-a", "dbx-fake-b", "@dbx-fake/c");
    assert.equal(requests.length, settled);
  });

  it("installs a later command's packages without losing earlier ones", async () => {
    const root = fakeCli("incremental", { "dbx-fake-a": "1.0.0", "dbx-fake-b": "1.0.0" });

    await ensure(root, "dbx-fake-a");
    await ensure(root, "dbx-fake-b");

    assert.equal(
      await resolved(root, "dbx-fake-a", "dbx-fake-b"),
      "dbx-fake-a@1.0.0,dbx-fake-b@1.0.0",
    );
  });

  it("replaces only packages whose pinned version changed", async () => {
    const root = fakeCli("upgrade", { "dbx-fake-a": "1.0.0", "dbx-fake-b": "1.0.0" });
    await ensure(root, "dbx-fake-a", "dbx-fake-b");
    const manifestPath = join(root, "package.json");
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as Record<string, unknown>;
    writeFileSync(
      manifestPath,
      JSON.stringify({
        ...manifest,
        peerDependencies: { "dbx-fake-a": "1.1.0", "dbx-fake-b": "1.0.0" },
      }),
    );
    const before = downloads().length;

    await ensure(root, "dbx-fake-a", "dbx-fake-b");

    assert.equal(
      await resolved(root, "dbx-fake-a", "dbx-fake-b"),
      "dbx-fake-a@1.1.0,dbx-fake-b@1.0.0",
    );
    assert.deepEqual(downloads().slice(before), ["dbx-fake-a/-/dbx-fake-a-1.1.0.tgz"]);
  });

  it("reports an unavailable package and leaves installed ones usable", async () => {
    const root = fakeCli("failure", { "dbx-fake-a": "1.0.0", "dbx-fake-missing": "9.9.9" });
    await ensure(root, "dbx-fake-a");

    await assert.rejects(ensure(root, "dbx-fake-a", "dbx-fake-missing"), (error) => {
      assert.match(String((error as { stderr?: string }).stderr), /dbx-fake-missing/);
      return true;
    });
    assert.equal(await resolved(root, "dbx-fake-a"), "dbx-fake-a@1.0.0");
  });

  it("relaunches once so the first invocation resolves freshly installed packages", async () => {
    const root = fakeCli("relaunch", { "dbx-fake-a": "1.0.0", "@dbx-fake/c": "1.0.0" });
    const main = join(root, "src", "main.ts");
    const env = { ...process.env, npm_config_registry: registry, NPM_CONFIG_REGISTRY: registry };

    const first = await run(bunExecutable(), [main], { cwd: root, env });
    assert.equal(first.stdout.trim(), "dbx-fake-a@1.0.0,@dbx-fake/c@1.0.0 1 cleared");

    const second = await run(bunExecutable(), [main], { cwd: root, env });
    assert.equal(second.stdout.trim(), "dbx-fake-a@1.0.0,@dbx-fake/c@1.0.0 first cleared");
  });

  it("continues in Bun when the bin started under Node", async () => {
    const root = fakeCli("bun-runtime", { "dbx-fake-a": "1.0.0" });
    const main = join(root, "src", "runtime.mjs");
    // Node runs the published JavaScript, not the TypeScript source.
    const installer = join(root, "src", "installer.mjs");
    await run(bunExecutable(), ["build", INSTALLER, "--target=node", `--outfile=${installer}`]);
    writeFileSync(
      main,
      [
        `const { preparePackages } = await import(${JSON.stringify(installer)});`,
        `await preparePackages(["dbx-fake-a"], { root: ${JSON.stringify(root)} });`,
        `console.log(process.versions.bun ? "bun" : "node", process.argv.slice(2).join(","));`,
      ].join("\n"),
    );
    const env = { ...process.env, npm_config_registry: registry, NPM_CONFIG_REGISTRY: registry };
    for (const attempt of ["installing", "installed"]) {
      const { stdout } = await run("node", [main, "slides", "--help"], { cwd: root, env });
      assert.equal(stdout.trim(), "bun slides,--help", attempt);
    }
  });

  it("resolves packages in every concurrent first invocation", async () => {
    const root = fakeCli("relaunch-concurrent", { "dbx-fake-a": "1.0.0", "@dbx-fake/c": "1.0.0" });
    const main = join(root, "src", "main.ts");
    const env = { ...process.env, npm_config_registry: registry, NPM_CONFIG_REGISTRY: registry };

    const results = await Promise.all(
      Array.from({ length: 4 }, () => run(bunExecutable(), [main], { cwd: root, env })),
    );

    // An invocation that finds the packages already installed runs without relaunching.
    const outputs = results.map(({ stdout }) => stdout.trim());
    for (const output of outputs) {
      assert.match(output, /^dbx-fake-a@1\.0\.0,@dbx-fake\/c@1\.0\.0 (?:1|first) cleared$/);
    }
    assert.ok(outputs.some((output) => output.endsWith(" 1 cleared")));
  });
});
