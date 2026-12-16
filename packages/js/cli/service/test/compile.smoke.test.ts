import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { compileWithBun } from "../src/_compile.ts";
import { compiledServicePackageDefine } from "../src/_package.ts";
import { SERVICE_START_NODE_ENV } from "../src/environment.ts";

describe("CLI service Bun compilation", () => {
  it("removes isolated and working-directory artifacts after compiler failure", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-compile-"));
    try {
      const temporaryDirectory = join(root, "temporary");
      const workingDirectory = join(root, "working");
      const executable = join(root, "bun");
      const recordedWorkingDirectory = join(root, "cwd");
      const existingArtifact = join(workingDirectory, ".existing.bun-build");
      const leakedArtifact = join(workingDirectory, ".leaked.bun-build");
      await mkdir(temporaryDirectory);
      await mkdir(workingDirectory);
      await writeFile(existingArtifact, "existing");
      await writeFile(
        executable,
        [
          "#!/bin/sh",
          `pwd > ${JSON.stringify(recordedWorkingDirectory)}`,
          'touch "$PWD/.isolated.bun-build"',
          `touch ${JSON.stringify(leakedArtifact)}`,
          "exit 7",
        ].join("\n"),
      );
      await chmod(executable, 0o755);

      await assert.rejects(() =>
        compileWithBun(
          executable,
          join(workingDirectory, "entrypoint.ts"),
          join(root, "output"),
          workingDirectory,
          [],
          temporaryDirectory,
        ),
      );

      assert.deepEqual(await readdir(temporaryDirectory), []);
      assert.match(await readFile(recordedWorkingDirectory, "utf8"), /dbx-tools-bun-compile-/);
      await stat(existingArtifact);
      await assert.rejects(() => stat(leakedArtifact), { code: "ENOENT" });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("embeds the owning package so compiled module URLs resolve", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-compile-"));
    try {
      const entrypoint = join(root, "entrypoint.ts");
      const output = join(root, process.platform === "win32" ? "command.exe" : "command");
      const resolver = fileURLToPath(new URL("../src/_package.ts", import.meta.url));
      await writeFile(
        entrypoint,
        [
          `import { resolveServicePackage } from ${JSON.stringify(resolver)};`,
          "const pkg = resolveServicePackage(import.meta.url);",
          "console.log(JSON.stringify({ name: pkg.name, version: pkg.version }));",
        ].join("\n"),
      );

      await compileWithBun(
        process.execPath.endsWith("bun") ? process.execPath : "bun",
        entrypoint,
        output,
        root,
        [],
        undefined,
        compiledServicePackageDefine({ name: "@example/gateway", version: "2.3.4" }),
      );

      const result = spawnSync(output, [], { encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), { name: "@example/gateway", version: "2.3.4" });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("captures NODE_ENV when the compiled command executes rather than when it builds", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-compile-env-"));
    try {
      const entrypoint = join(root, "entrypoint.ts");
      const output = join(root, process.platform === "win32" ? "command.exe" : "command");
      await writeFile(
        entrypoint,
        [
          `import { serviceExecuteEnv } from ${JSON.stringify(fileURLToPath(new URL("../src/_environment.ts", import.meta.url)))};`,
          `import { serviceStartEnv } from ${JSON.stringify(fileURLToPath(new URL("../src/environment.ts", import.meta.url)))};`,
          'const env = serviceExecuteEnv({ environment: { NODE_ENV: "production" } }, process.env);',
          `console.log(JSON.stringify({ service: env.NODE_ENV, saved: env[${JSON.stringify(SERVICE_START_NODE_ENV)}], restored: serviceStartEnv(env).NODE_ENV }));`,
        ].join("\n"),
      );
      await compileWithBun(process.execPath, entrypoint, output, root);

      for (const nodeEnv of [undefined, "", "development", "production", "custom"]) {
        const result = spawnSync(output, [], {
          cwd: root,
          env: { ...process.env, NODE_ENV: nodeEnv },
          encoding: "utf8",
        });
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(JSON.parse(result.stdout), {
          service: "production",
          ...(nodeEnv === undefined ? {} : { saved: nodeEnv, restored: nodeEnv }),
        });
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("keeps a guarded dynamic import of an absent optional peer from failing at startup", async () => {
    const root = await mkdtemp(join(tmpdir(), "dbx-tools-cli-service-compile-stub-"));
    try {
      const output = join(root, process.platform === "win32" ? "command.exe" : "command");
      await writeFile(
        join(root, "loader.ts"),
        'import "absent-peer/native";\nexport const loaded = true;\n',
      );
      await writeFile(
        join(root, "entrypoint.ts"),
        [
          'console.log("started");',
          "try {",
          '  await import("./loader.ts");',
          "} catch (error) {",
          "  console.log((error as Error).message);",
          "}",
        ].join("\n"),
      );

      await compileWithBun(
        process.execPath,
        join(root, "entrypoint.ts"),
        output,
        root,
        [],
        undefined,
        {},
        ["absent-peer"],
      );

      const result = spawnSync(output, [], { cwd: root, encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(
        result.stdout.trim(),
        "started\noptional peer absent-peer/native is not installed",
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
