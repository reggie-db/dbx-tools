import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";

import {
  FrpConfigSchema,
  FrpOptionsSchema,
  frpAssetName,
  resolveFrpConfig,
  startFrpTunnel,
  superviseFrp,
  writeFrpConfig,
} from "../src/frp.ts";
import { startPathProxy } from "../src/path-proxy.ts";

describe("frp", () => {
  it("derives resolved fields from the options while keeping authentication optional", () => {
    assert.equal(FrpOptionsSchema.safeParse({ port: 8000 }).success, true);
    assert.equal(FrpConfigSchema.safeParse({ port: 8000 }).success, false);
    const resolved = resolveFrpConfig({ publicDomain: "demo.example.com", port: 8000 });
    assert.deepEqual(FrpConfigSchema.parse(resolved), resolved);
    assert.equal(FrpConfigSchema.shape.token.isOptional(), true);
    assert.equal(FrpConfigSchema.safeParse({ ...resolved, targetPort: 65536 }).success, false);
  });

  it("selects published Darwin and Linux assets", () => {
    assert.equal(frpAssetName("0.68.1", "darwin", "arm64"), "frp_0.68.1_darwin_arm64.tar.gz");
    assert.equal(frpAssetName("0.68.1", "darwin", "x64"), "frp_0.68.1_darwin_amd64.tar.gz");
    assert.equal(frpAssetName("0.68.1", "linux", "arm64"), "frp_0.68.1_linux_arm64.tar.gz");
    assert.equal(frpAssetName("0.68.1", "linux", "x64"), "frp_0.68.1_linux_amd64.tar.gz");
    assert.throws(() => frpAssetName("0.68.1", "win32", "x64"), /no supported release asset/);
  });

  it("renders the MediaMix-style WSS HTTP proxy config", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "frpc-config-"));
    try {
      const resolved = resolveFrpConfig({
        publicDomain: "inspire.example.com",
        token: 'secret"token',
        port: 8000,
      });
      assert.ok(resolved);
      const path = await writeFrpConfig(resolved, { HOME: homeDir });
      assert.equal(
        await readFile(path, "utf8"),
        [
          'serverAddr = "inspire.example.com"',
          "serverPort = 443",
          'transport.protocol = "wss"',
          "loginFailExit = false",
          'auth.token = "secret\\\"token"',
          "",
          "[[proxies]]",
          'name = "inspire"',
          'type = "http"',
          "localPort = 8000",
          'customDomains = ["inspire.example.com"]',
          'locations = ["/inspire"]',
          "",
        ].join("\n"),
      );
    } finally {
      await rm(homeDir, { recursive: true, force: true });
    }
  });

  it("reads path, strip-prefix, and port settings from configuration", () => {
    const resolved = withEnv(
      { FRP_PATH: "/env-path/", FRP_STRIP_PREFIX: "no", FRP_SERVER_PORT: "7000" },
      () => resolveFrpConfig({ publicDomain: "dbx.example.com", port: 8000 }),
    );
    assert.equal(resolved?.path, "/env-path");
    assert.equal(resolved?.stripPrefix, false);
    assert.equal(resolved?.serverPort, 7000);
    assert.throws(
      () =>
        withEnv({ FRP_SERVER_PORT: "many" }, () =>
          resolveFrpConfig({ publicDomain: "dbx.example.com", port: 8000 }),
        ),
      /Invalid serverPort from FRP_SERVER_PORT/,
    );
  });

  it("uses the configured path and strip-prefix setting", () => {
    const resolved = resolveFrpConfig({
      publicDomain: "dbx.example.com",
      proxyName: "demo1",
      path: "/demo1/",
      stripPrefix: false,
      port: 8000,
    });
    assert.ok(resolved);
    assert.equal(resolved.path, "/demo1");
    assert.equal(resolved.stripPrefix, false);
  });

  it("keeps concurrent client configurations distinct and private", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "frpc-private-config-"));
    try {
      const first = resolveFrpConfig({ publicDomain: "one.example.com", port: 8000, token: "one" });
      const second = resolveFrpConfig({
        publicDomain: "two.example.com",
        port: 8001,
        token: "two",
      });
      assert.ok(first);
      assert.ok(second);
      const firstPath = await writeFrpConfig(first, { HOME: homeDir });
      await chmod(dirname(firstPath), 0o777);
      const secondPath = await writeFrpConfig(second, { HOME: homeDir });
      assert.notEqual(firstPath, secondPath);
      assert.match(await readFile(firstPath, "utf8"), /auth.token = "one"/);
      assert.match(await readFile(secondPath, "utf8"), /auth.token = "two"/);
      assert.equal((await stat(firstPath)).mode & 0o777, 0o600);
      assert.equal((await stat(secondPath)).mode & 0o777, 0o600);
      assert.equal((await stat(dirname(secondPath))).mode & 0o777, 0o700);
    } finally {
      await rm(homeDir, { recursive: true, force: true });
    }
  });

  it("closes the path proxy when installation fails without mutating configuration", async () => {
    const config = resolveFrpConfig({ publicDomain: "one.example.com", port: 8000 });
    assert.ok(config);
    const targetPort = config.targetPort;
    let proxyPort: number | undefined;
    await assert.rejects(
      startFrpTunnel(config, {
        installFrp: async () => {
          throw new Error("fixture installation failure");
        },
        startPathProxy: async (...arguments_) => {
          const proxy = await startPathProxy(...arguments_);
          proxyPort = proxy.port;
          return proxy;
        },
        superviseFrp,
        writeFrpConfig,
      }),
      /fixture installation failure/,
    );
    assert.equal(config.targetPort, targetPort);
    assert.ok(proxyPort);
    await assert.rejects(fetch(`http://127.0.0.1:${proxyPort}/one/api`));
  });

  it("removes private configuration and closes resources exactly once on shutdown", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "frpc-client-stop-"));
    try {
      const config = resolveFrpConfig({ publicDomain: "one.example.com", port: 8000 });
      assert.ok(config);
      let configPath: string | undefined;
      let stops = 0;
      let proxyCloses = 0;
      const client = await startFrpTunnel(config, {
        installFrp: async () => ({ HOME: homeDir }),
        startPathProxy: async () => ({
          port: 9000,
          close: async () => {
            proxyCloses += 1;
          },
        }),
        superviseFrp: (_resolved, _environment, path) => {
          configPath = path;
          return {
            stop: async () => {
              stops += 1;
            },
          };
        },
        writeFrpConfig,
      });
      assert.ok(configPath);
      await stat(configPath);
      await Promise.all([client.stop(), client.stop()]);
      assert.equal(stops, 1);
      assert.equal(proxyCloses, 1);
      await assert.rejects(stat(configPath), { code: "ENOENT" });
    } finally {
      await rm(homeDir, { recursive: true, force: true });
    }
  });

  it("removes configuration and the path proxy when supervision cannot start", async () => {
    const homeDir = await mkdtemp(join(tmpdir(), "frpc-client-start-"));
    try {
      const config = resolveFrpConfig({ publicDomain: "one.example.com", port: 8000 });
      assert.ok(config);
      let configPath: string | undefined;
      let proxyCloses = 0;
      await assert.rejects(
        startFrpTunnel(config, {
          installFrp: async () => ({ HOME: homeDir }),
          startPathProxy: async () => ({
            port: 9000,
            close: async () => {
              proxyCloses += 1;
            },
          }),
          superviseFrp: (_resolved, _environment, path) => {
            configPath = path;
            throw new Error("fixture supervision failure");
          },
          writeFrpConfig,
        }),
        /fixture supervision failure/,
      );
      assert.equal(proxyCloses, 1);
      assert.ok(configPath);
      await assert.rejects(stat(configPath), { code: "ENOENT" });
    } finally {
      await rm(homeDir, { recursive: true, force: true });
    }
  });
});

function withEnv<T>(values: Record<string, string | undefined>, run: () => T): T {
  const previous = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  try {
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    return run();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
