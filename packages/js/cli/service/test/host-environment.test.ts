import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { CliServiceHost } from "../src/_host.ts";
import { resolveServicePaths } from "../src/_paths.ts";
import { defineService } from "../src/definition.ts";
import { SERVICE_START_NODE_ENV } from "../src/environment.ts";

describe("CLI service environment process boundary", () => {
  for (const nodeEnv of [undefined, "", "development", "production", "custom"]) {
    it(`restores ${JSON.stringify(nodeEnv) ?? "absent"} NODE_ENV in a real subprocess`, async () => {
      const root = await mkdtemp(join(tmpdir(), "dbx-tools-service-env-"));
      const report = Promise.withResolvers<string>();
      const server = createServer((socket) => {
        let data = "";
        socket.setEncoding("utf8");
        socket.on("data", (chunk) => {
          data += chunk;
        });
        socket.on("end", () => report.resolve(data));
        socket.on("error", report.reject);
      });
      server.on("error", report.reject);
      await new Promise<void>((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
      });
      const address = server.address();
      assert.ok(address && typeof address !== "string");
      const source = [
        'import { spawnSync } from "node:child_process";',
        'import { connect } from "node:net";',
        "let report;",
        "try {",
        `const { serviceStartEnv } = await import(${JSON.stringify(fileURLToPath(new URL("../src/environment.ts", import.meta.url)))});`,
        `const key = ${JSON.stringify(SERVICE_START_NODE_ENV)};`,
        `const child = spawnSync(process.execPath, ["-e", "console.log(JSON.stringify(process.env))"], { env: serviceStartEnv(), encoding: "utf8", cwd: ${JSON.stringify(root)} });`,
        "if (child.status !== 0) throw new Error(child.stderr);",
        "const restored = JSON.parse(child.stdout);",
        "report = {",
        "service: process.env.NODE_ENV, saved: process.env[key],",
        "savedPresent: Object.hasOwn(process.env, key),",
        "restored: restored.NODE_ENV, restoredPresent: Object.hasOwn(restored, 'NODE_ENV'),",
        "transportPresent: Object.hasOwn(restored, key), uv: restored.UV_CONSTRAINT,",
        "};",
        "} catch (error) { report = { error: String(error) }; }",
        `const socket = connect(${address.port}, "127.0.0.1", () => socket.end(JSON.stringify(report)));`,
      ].join("\n");
      // Construct the definition first; only execution reads the caller's mode.
      const definition = defineService(import.meta.url, {
        command: {
          executable: process.execPath,
          arguments: ["-e", source],
          cwd: root,
          environment: { UV_CONSTRAINT: "/policy/constraints.txt" },
        },
      });
      const paths = resolveServicePaths(definition, {
        platform: process.platform,
        environment: {},
        homeDirectory: root,
        temporaryDirectory: root,
      });
      const tray = {
        ready: async () => {},
        onClick: async () => tray,
        onError: () => {},
        onExit: () => {},
      };
      const host = new CliServiceHost(
        definition,
        paths,
        () => report.reject(new Error("service failed")),
        {
          createTray: () => tray as never,
        },
      );
      const original = process.env.NODE_ENV;
      try {
        if (nodeEnv === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = nodeEnv;
        await host.start();
        assert.deepEqual(JSON.parse(await report.promise), {
          service: "production",
          ...(nodeEnv === undefined ? {} : { saved: nodeEnv, restored: nodeEnv }),
          savedPresent: nodeEnv !== undefined,
          restoredPresent: nodeEnv !== undefined,
          transportPresent: false,
          uv: "/policy/constraints.txt",
        });
      } finally {
        if (original === undefined) delete process.env.NODE_ENV;
        else process.env.NODE_ENV = original;
        await host.stop();
        await new Promise<void>((resolve, reject) =>
          server.close((error) => (error ? reject(error) : resolve())),
        );
        await rm(root, { recursive: true, force: true });
      }
    });
  }
});
